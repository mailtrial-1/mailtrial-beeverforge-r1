import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { CloudflareRestClient } from "./cloudflare-client";
import { MailtrapRestClient } from "./mailtrap-client";
import { provision, teardown } from "./provision";
import { Manifest } from "./manifest";

const ENV_PATH = ".env";
const PROVISION_DIR = "provision";

function manifestPath(slug: string) {
  return join(PROVISION_DIR, `${slug}.json`);
}

function loadManifest(slug: string): Manifest | null {
  const p = manifestPath(slug);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

function writeEnv(updates: Record<string, string>) {
  let existing: Record<string, string> = {};
  if (existsSync(ENV_PATH)) {
    for (const line of readFileSync(ENV_PATH, "utf8").split("\n")) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) existing[m[1]] = m[2];
    }
  }
  const merged = { ...existing, ...updates };
  const content = Object.entries(merged)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  writeFileSync(ENV_PATH, content + "\n");
}

function writeManifest(m: Manifest) {
  mkdirSync(PROVISION_DIR, { recursive: true });
  writeFileSync(manifestPath(m.slug), JSON.stringify(m, null, 2));
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "teardown") {
    const slug = process.env.TRIAL_SLUG || "";
    const base = process.env.BASE_DOMAIN || "";
    const dryRun = args.includes("--dry-run");
    const manifest = loadManifest(slug);
    if (!manifest) {
      console.error("No manifest found for slug", slug);
      process.exit(1);
    }
    const cf = new CloudflareRestClient();
    const mt = new MailtrapRestClient();
    const result = await teardown(cf, mt, manifest, { slug, baseDomain: base }, dryRun);
    console.log(dryRun ? "[dry-run] resources that would be removed:" : "Removed:");
    for (const d of result.deleted) console.log(`  - ${d}`);
    if (result.errors.length) {
      console.error("Errors:");
      for (const e of result.errors) console.error(`  - ${e}`);
      process.exit(1);
    }
    return;
  }

  if (args[0] === "status") {
    const slug = process.env.TRIAL_SLUG || "";
    const manifest = loadManifest(slug);
    const cf = new CloudflareRestClient();
    const mt = new MailtrapRestClient();
    if (!manifest) {
      console.log("No manifest; not provisioned");
      return;
    }
    const zone = await cf.findZone(process.env.BASE_DOMAIN || "");
    const domain = manifest.sending_domain_id
      ? await mt.getSendingDomain(manifest.sending_domain_id)
      : null;
    console.log("Resource status:");
    console.log(
      `  sending domain ${manifest.sending_domain_name}: dns_verified=${domain?.dns_verified}, compliance=${domain?.compliance_status}`,
    );
    if (manifest.tunnel_id) {
      const t = await cf.getTunnel(manifest.tunnel_id);
      console.log(`  tunnel ${manifest.tunnel_name}: exists=${!!t}`);
    }
    if (zone && manifest.cname_record_id) {
      const records = await cf.listDnsRecords(zone.id);
      const cname = records.find((r) => r.id === manifest.cname_record_id);
      console.log(`  CNAME record: exists=${!!cname}`);
    }
    return;
  }

  // default: provision
  const slug = process.env.TRIAL_SLUG || "";
  const base = process.env.BASE_DOMAIN || "";
  const cf = new CloudflareRestClient();
  const mt = new MailtrapRestClient();

  // re-use manifest if present (idempotent)
  const existing = loadManifest(slug);
  const result = await provision(cf, mt, { slug, baseDomain: base }, writeEnv, (m) => {
    writeManifest(m);
  });

  if (!result.ok) {
    if (result.conflict) {
      console.error(result.conflict);
      process.exit(1);
    }
    console.error(result.errors.join("\n"));
    process.exit(1);
  }
  console.log("Provision complete.");
  console.log(`  sending domain: ${result.manifest.sending_domain_name}`);
  console.log(`  app URL: https://app-${slug}.${base}`);
  console.log(`  manifest written to ${manifestPath(slug)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
