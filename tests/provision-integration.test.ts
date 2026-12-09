import { describe, it, expect, beforeEach } from "vitest";
import { CloudflareClient, MailtrapClient, DnsRecord } from "../provision/clients";
import { provision, teardown, findForeignZoneRecords } from "../provision/provision";
import { Manifest } from "../provision/manifest";

class MemoryCf implements CloudflareClient {
  zoneId = "zone-1";
  records: DnsRecord[] = [];
  tunnels = new Map<string, string>();
  deleted: string[] = [];
  private c = 0;

  async findZone(base: string) {
    return { id: this.zoneId, name: base };
  }
  async listDnsRecords(zoneId: string, name?: string): Promise<DnsRecord[]> {
    return this.records.filter((r) => !name || r.name.includes(name));
  }
  async createDnsRecord(zoneId: string, r: any) {
    const rec: DnsRecord = {
      id: `rec-${++this.c}`,
      type: r.type,
      name: r.name,
      content: r.content,
      comment: r.comment,
      proxied: r.proxied,
    };
    this.records.push(rec);
    return { id: rec.id };
  }
  async deleteDnsRecord(zoneId: string, id: string) {
    this.deleted.push(`dns:${id}`);
    this.records = this.records.filter((r) => r.id !== id);
  }
  async createTunnel(name: string) {
    this.tunnels.set(name, `t-${name}`);
    return { id: `t-${name}`, token: "tok", hostname: `t-${name}.cfargotunnel.com` };
  }
  async deleteTunnel(id: string) {
    this.deleted.push(`tunnel:${id}`);
  }
  async createHostnameCname(zoneId: string, hostname: string, tunnelId: string) {
    const rec: DnsRecord = { id: `rec-cname-${++this.c}`, type: "CNAME", name: hostname, content: `${tunnelId}.cfargotunnel.com`, proxied: true, comment: undefined };
    this.records.push(rec);
    return { id: rec.id };
  }
  async getTunnel(id: string) {
    return this.tunnels.has(id) ? { id, name: id } : null;
  }
}

class MemoryMt implements MailtrapClient {
  domains: { id: string; domain_name: string }[] = [];
  folders: { id: string; name: string }[] = [];
  webhooks: { id: string; url: string }[] = [];
  deleted: string[] = [];

  async listSendingDomains() {
    return this.domains;
  }
  async createSendingDomain(domain: string) {
    const d = { id: "dom-1", domain_name: domain };
    this.domains.push(d);
    return {
      id: d.id,
      domain_name: domain,
      dns_records: [
        { record_type: "TXT", host: domain, value: "v=spf1 include:spf.mailtrap.io ~all" },
        { record_type: "TXT", host: `mailtrap-verification.${domain}`, value: "verification-token" },
        { record_type: "CNAME", host: `dkim1.${domain}`, value: "dkim1.mailtrap.io" },
        { record_type: "CNAME", host: `dkim2.${domain}`, value: "dkim2.mailtrap.io" },
        { record_type: "TXT", host: `_dmarc.${domain}`, value: "v=DMARC1; p=none;" },
      ],
      dns_verified: true,
      compliance_status: "compliant",
    };
  }
  async getSendingDomain(id: string) {
    const d = this.domains.find((x) => x.id === id);
    return d ? { id: d.id, domain_name: d.domain_name, dns_verified: true, compliance_status: "compliant" } : null;
  }
  async deleteSendingDomain(id: string) {
    this.deleted.push(`domain:${id}`);
    this.domains = this.domains.filter((d) => d.id !== id);
  }
  async createInboundFolder(name: string) {
    const f = { id: "folder-1", name };
    this.folders.push(f);
    return { id: f.id };
  }
  async listInboundFolders() {
    return this.folders;
  }
  async createWebhook(folderId: string, url: string) {
    const w = { id: "w-1", url };
    this.webhooks.push(w);
    return { id: w.id, secret: "supersecret" };
  }
  async listWebhooks() {
    return this.webhooks;
  }
  async deleteWebhook(id: string) {
    this.deleted.push(`webhook:${id}`);
  }
  async deleteInboundFolder(id: string) {
    this.deleted.push(`folder:${id}`);
  }
}

function makeClients() {
  const cf = new MemoryCf();
  const mt = new MemoryMt();
  return { cf, mt };
}

describe("provision", () => {
  let cf: MemoryCf;
  let mt: MemoryMt;
  let env: Record<string, string>;
  let manifests: Manifest[];

  beforeEach(() => {
    ({ cf, mt } = makeClients());
    env = {};
    manifests = [];
  });

  const writeEnv = (u: Record<string, string>) => { Object.assign(env, u); };
  const writeManifest = (m: Manifest) => manifests.push(m);

  it("provisions and writes manifest + env", async () => {
    const r = await provision(cf, mt, { slug: "bmad", baseDomain: "example.com" }, writeEnv, writeManifest);
    expect(r.ok).toBe(true);
    expect(r.manifest.sending_domain_name).toBe("bmad.example.com");
    expect(r.manifest.dns_record_ids.length).toBe(5);
    expect(r.manifest.tunnel_id).toBeTruthy();
    expect(env.TUNNEL_TOKEN).toBe("tok");
    expect(env.MAILTRAP_WEBHOOK_SECRET).toBe("supersecret");
    expect(env.MAIL_FROM_DOMAIN).toBe("bmad.example.com");
    expect(env.PUBLIC_BASE_URL).toBe("https://app-bmad.example.com");
    expect(manifests.length).toBe(1);
  });

  it("refuses when another sending domain exists", async () => {
    mt.domains.push({ id: "other", domain_name: "other.example.com" });
    const r = await provision(cf, mt, { slug: "bmad", baseDomain: "example.com" }, writeEnv, writeManifest);
    expect(r.ok).toBe(false);
    expect(r.conflict).toContain("other.example.com");
  });

  it("rejects invalid slug", async () => {
    const r = await provision(cf, mt, { slug: "Bad Slug", baseDomain: "example.com" }, writeEnv, writeManifest);
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toContain("DNS label");
  });

  it("detects foreign zone records", async () => {
    cf.records.push({ id: "foreign", type: "A", name: "bmad.example.com", content: "1.2.3.4" });
    const foreign = await findForeignZoneRecords(cf, "zone-1", "bmad", "example.com", new Set());
    expect(foreign.length).toBe(1);
    expect(foreign[0].id).toBe("foreign");
  });

  it("teardown dry-run lists resources without deleting", async () => {
    const r = await provision(cf, mt, { slug: "bmad", baseDomain: "example.com" }, writeEnv, writeManifest);
    const t = await teardown(cf, mt, r.manifest, { slug: "bmad", baseDomain: "example.com" }, true);
    expect(t.deleted.length).toBeGreaterThan(0);
    expect(mt.domains.length).toBe(1); // not deleted in dry-run
    expect(cf.records.length).toBe(6); // 5 dns + 1 cname unchanged
  });

  it("teardown removes resources and leaves unrelated records", async () => {
    const r = await provision(cf, mt, { slug: "bmad", baseDomain: "example.com" }, writeEnv, writeManifest);
    cf.records.push({ id: "unrelated", type: "A", name: "www.other.com", content: "1.2.3.4" });
    const t = await teardown(cf, mt, r.manifest, { slug: "bmad", baseDomain: "example.com" }, false);
    expect(t.ok).toBe(true);
    expect(mt.domains.length).toBe(0);
    expect(cf.records.some((x) => x.id === "unrelated")).toBe(true);
  });
});
