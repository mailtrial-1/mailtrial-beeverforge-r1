import {
  CloudflareClient,
  MailtrapClient,
  DnsRecord,
} from "./clients";
import {
  Manifest,
  emptyManifest,
  isValidSlug,
  sendingDomainFor,
  appHostnameFor,
  tunnelNameFor,
  inboundFolderNameFor,
  dnsComment,
  normalizeDnsRecord,
} from "./manifest";

export interface ProvisionConfig {
  slug: string;
  baseDomain: string;
}

export interface ProvisionResult {
  ok: boolean;
  manifest: Manifest;
  errors: string[];
  conflict?: string;
}

export function preflightSlug(slug: string): string | null {
  if (!isValidSlug(slug)) return "Slug must be a valid lowercase DNS label";
  return null;
}

export async function findForeignZoneRecords(
  cf: CloudflareClient,
  zoneId: string,
  slug: string,
  base: string,
  ownedIds: Set<string>,
): Promise<DnsRecord[]> {
  const all = await cf.listDnsRecords(zoneId);
  const mine = all.filter((r) => r.comment === dnsComment(slug));
  return all.filter((r) => {
    if (mine.some((m) => m.id === r.id)) return false;
    if (!ownedIds.has(r.id) && (r.comment ?? "").startsWith("mailtrial:")) return false;
    const name = r.name.endsWith(".")
      ? r.name.slice(0, -1)
      : r.name;
    return (
      name === sendingDomainFor(slug, base) ||
      name.endsWith("." + sendingDomainFor(slug, base)) ||
      name === appHostnameFor(slug, base) ||
      name.endsWith("." + appHostnameFor(slug, base))
    );
  });
}

export async function provision(
  cf: CloudflareClient,
  mt: MailtrapClient,
  config: ProvisionConfig,
  writeEnv: (update: Record<string, string>) => void,
  writeManifest: (m: Manifest) => void,
): Promise<ProvisionResult> {
  const errors: string[] = [];
  const manifest = emptyManifest(config.slug);

  const slugErr = preflightSlug(config.slug);
  if (slugErr) return { ok: false, manifest, errors: [slugErr] };

  // preflight: zone
  const zone = await cf.findZone(config.baseDomain);
  if (!zone) return { ok: false, manifest, errors: [`Zone not found for ${config.baseDomain}`] };

  // preflight: foreign records
  const foreign = await findForeignZoneRecords(cf, zone.id, config.slug, config.baseDomain, new Set());
  if (foreign.length > 0) {
    return {
      ok: false,
      manifest,
      errors: [],
      conflict: `Foreign records exist at ${foreign.map((r) => r.name).join(", ")} — refusing to proceed`,
    };
  }

  // preflight: no other sending domain in Mailtrap
  const existingDomains = await mt.listSendingDomains();
  if (existingDomains.length > 0) {
    const other = existingDomains.find((d) => d.domain_name !== sendingDomainFor(config.slug, config.baseDomain));
    if (other) {
      return {
        ok: false,
        manifest,
        errors: [],
        conflict: `Another trial's sending domain exists: ${other.domain_name}; stop and name it`,
      };
    }
  }

  // 1. create sending domain
  const domain = await mt.createSendingDomain(sendingDomainFor(config.slug, config.baseDomain));
  manifest.sending_domain_id = domain.id;
  manifest.sending_domain_name = domain.domain_name;

  // 2. create DNS records from domain.dns_records
  for (const raw of domain.dns_records ?? []) {
    const rec = normalizeDnsRecord(raw);
    const created = await cf.createDnsRecord(zone.id, {
      type: rec.type,
      name: rec.name,
      content: rec.value,
      proxied: false,
      comment: dnsComment(config.slug),
    });
    manifest.dns_record_ids.push(created.id);
  }

  // 3. tunnel + hostname
  const tunnelName = tunnelNameFor(config.slug);
  const tunnel = await cf.createTunnel(tunnelName);
  manifest.tunnel_id = tunnel.id;
  manifest.tunnel_name = tunnelName;
  writeEnv({ TUNNEL_TOKEN: tunnel.token });

  const hostname = appHostnameFor(config.slug, config.baseDomain);
  const cname = await cf.createHostnameCname(zone.id, hostname, tunnel.id);
  manifest.cname_record_id = cname.id;
  writeEnv({
    PUBLIC_BASE_URL: `https://${hostname}`,
    MAIL_FROM_DOMAIN: sendingDomainFor(config.slug, config.baseDomain),
  });

  // 4. inbound folder + webhook
  const folderName = inboundFolderNameFor(config.slug);
  const folder = await mt.createInboundFolder(folderName);
  manifest.inbound_folder_id = folder.id;
  const webhook = await mt.createWebhook(folder.id, `https://${hostname}/api/webhooks/mailtrap`);
  manifest.webhook_id = webhook.id;
  writeEnv({
    MAILTRAP_INBOUND_FOLDER: folderName,
    MAILTRAP_WEBHOOK_SECRET: webhook.secret,
  });

  writeManifest(manifest);
  return { ok: true, manifest, errors };
}

export interface TeardownResult {
  ok: boolean;
  deleted: string[];
  errors: string[];
}

export async function teardown(
  cf: CloudflareClient,
  mt: MailtrapClient,
  manifest: Manifest,
  config: ProvisionConfig,
  dryRun: boolean,
): Promise<TeardownResult> {
  const deleted: string[] = [];
  const errors: string[] = [];
  const zone = await cf.findZone(config.baseDomain);
  if (!zone) return { ok: false, deleted, errors: ["Zone not found"] };

  const step = async (label: string, fn: () => Promise<void>) => {
    deleted.push(label);
    if (!dryRun) {
      try {
        await fn();
      } catch (e) {
        errors.push(`${label}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  };

  // reverse order
  if (manifest.webhook_id) await step("webhook", () => mt.deleteWebhook(manifest.webhook_id!));
  for (const inboxId of manifest.inbox_ids) {
    // per-user inboxes are removed with their containing folder
    await step(`inbox ${inboxId} (with folder)`, () => Promise.resolve());
  }
  if (manifest.inbound_folder_id) await step("inbound folder", () => mt.deleteInboundFolder(manifest.inbound_folder_id!));
  if (manifest.tunnel_id) await step("tunnel", () => cf.deleteTunnel(manifest.tunnel_id!));
  if (manifest.cname_record_id && zone) await step("CNAME record", () => cf.deleteDnsRecord(zone!.id, manifest.cname_record_id!));
  if (manifest.sending_domain_id) await step("sending domain", () => mt.deleteSendingDomain(manifest.sending_domain_id!));
  for (const rid of manifest.dns_record_ids) {
    if (zone) await step(`dns record ${rid}`, () => cf.deleteDnsRecord(zone!.id, rid));
  }

  return { ok: errors.length === 0, deleted, errors };
}