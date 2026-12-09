import { MailtrapClient } from "./clients";

const ACCOUNT_BASE = "https://mailtrap.io";

function token() {
  return process.env.MAILTRAP_API_TOKEN || "";
}

async function mtRequest(path: string, init: RequestInit = {}) {
  const res = await fetch(`${ACCOUNT_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token()}`,
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string>),
    },
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: res.status, json };
}

function accountId() {
  return process.env.MAILTRAP_ACCOUNT_ID || "";
}

export class MailtrapRestClient implements MailtrapClient {
  async listSendingDomains() {
    const { json } = await mtRequest(`/api/accounts/${accountId()}/sending_domains`);
    return (json?.data ?? json ?? []).map((d: any) => ({
      id: d.id,
      domain_name: d.domain_name,
    }));
  }

  async createSendingDomain(domain: string) {
    const { status, json } = await mtRequest(`/api/domains`, {
      method: "POST",
      body: JSON.stringify({ domain: { domain_name: domain } }),
    });
    if (status >= 400) throw new Error(json?.errors?.join("; ") || `HTTP ${status}`);
    const d = json.domain ?? json;
    return {
      id: d.id,
      domain_name: d.domain_name,
      dns_records: d.dns_records ?? [],
      dns_verified: d.dns_verified ?? false,
      compliance_status: d.compliance_status ?? "",
    };
  }

  async getSendingDomain(id: string) {
    const { status, json } = await mtRequest(`/api/domains/${id}`);
    if (status === 404) return null;
    const d = json.domain ?? json;
    return {
      id: d.id,
      domain_name: d.domain_name,
      dns_verified: d.dns_verified ?? false,
      compliance_status: d.compliance_status ?? "",
    };
  }

  async deleteSendingDomain(id: string) {
    await mtRequest(`/api/accounts/${accountId()}/sending_domains/${id}`, { method: "DELETE" });
  }

  async createInboundFolder(name: string) {
    const { json } = await mtRequest(`/api/inbound/folders`, {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    const f = json.folder ?? json;
    return { id: f.id };
  }

  async listInboundFolders() {
    const { json } = await mtRequest(`/api/inbound/folders`);
    return (json?.data ?? json ?? []).map((f: any) => ({ id: f.id, name: f.name }));
  }

  async createWebhook(folderId: string, url: string) {
    const { json } = await mtRequest(`/api/webhooks`, {
      method: "POST",
      body: JSON.stringify({
        webhook: { url, webhook_type: "inbound_receiving" },
      }),
    });
    const w = json.webhook ?? json;
    return { id: w.id, secret: w.signing_secret ?? w.secret ?? "" };
  }

  async listWebhooks() {
    const { json } = await mtRequest(`/api/webhooks`);
    return (json?.data ?? json ?? []).map((w: any) => ({ id: w.id, url: w.url }));
  }

  async deleteWebhook(id: string) {
    await mtRequest(`/api/webhooks/${id}`, { method: "DELETE" });
  }

  async deleteInboundFolder(id: string) {
    await mtRequest(`/api/inbound/folders/${id}`, { method: "DELETE" });
  }
}