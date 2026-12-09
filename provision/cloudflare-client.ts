import { CloudflareClient, DnsRecord } from "./clients";

const CLOUDFLARE_BASE = "https://api.cloudflare.com/client/v4";

function token() {
  return process.env.CLOUDFLARE_API_TOKEN || "";
}

async function cfRequest(path: string, init: RequestInit = {}) {
  const res = await fetch(`${CLOUDFLARE_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token()}`,
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string>),
    },
  });
  const json = await res.json();
  return json;
}

export class CloudflareRestClient implements CloudflareClient {
  async findZone(baseDomain: string) {
    const data = await cfRequest(`/zones?name=${encodeURIComponent(baseDomain)}`);
    const zones = data.result ?? [];
    return zones.length ? { id: zones[0].id, name: zones[0].name } : null;
  }

  async listDnsRecords(zoneId: string, name?: string): Promise<DnsRecord[]> {
    const data = await cfRequest(
      `/zones/${zoneId}/dns_records?per_page=1000${name ? `&name=${encodeURIComponent(name)}` : ""}`,
    );
    return (data.result ?? []).map((r: any) => ({
      id: r.id,
      type: r.type,
      name: r.name,
      content: r.content,
      comment: r.comment ?? undefined,
      proxied: r.proxied,
    }));
  }

  async createDnsRecord(
    zoneId: string,
    record: { type: string; name: string; content: string; proxied: boolean; comment: string },
  ) {
    const data = await cfRequest(`/zones/${zoneId}/dns_records`, {
      method: "POST",
      body: JSON.stringify({
        type: record.type,
        name: record.name,
        content: record.content,
        proxied: record.proxied,
        comment: record.comment,
        ttl: 1,
      }),
    });
    return { id: data.result.id };
  }

  async deleteDnsRecord(zoneId: string, id: string) {
    await cfRequest(`/zones/${zoneId}/dns_records/${id}`, { method: "DELETE" });
  }

  async createTunnel(name: string) {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || "";
    const data = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/cfd_tunnel`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name, config_src: "cloudflare" }),
    }).then((r) => r.json());
    const tunnel = data.result;
    const tokenData = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/cfd_tunnel/${tunnel.id}/token`,
      {
        headers: { Authorization: `Bearer ${token()}` },
      },
    ).then((r) => r.json());
    return {
      id: tunnel.id,
      token: tokenData.result,
      hostname: `${tunnel.id}.cfargotunnel.com`,
    };
  }

  async deleteTunnel(id: string) {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || "";
    await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/cfd_tunnel/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token()}` },
    });
  }

  async createHostnameCname(zoneId: string, hostname: string, tunnelId: string) {
    const data = await cfRequest(`/zones/${zoneId}/dns_records`, {
      method: "POST",
      body: JSON.stringify({
        type: "CNAME",
        name: hostname,
        content: `${tunnelId}.cfargotunnel.com`,
        proxied: true,
      }),
    });
    return { id: data.result.id };
  }

  async getTunnel(id: string) {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || "";
    const data = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/cfd_tunnel/${id}`,
      { headers: { Authorization: `Bearer ${token()}` } },
    ).then((r) => r.json());
    return data.result ? { id: data.result.id, name: data.result.name } : null;
  }
}