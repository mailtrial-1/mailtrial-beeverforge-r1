export interface CloudflareClient {
  findZone(baseDomain: string): Promise<{ id: string; name: string } | null>;
  listDnsRecords(zoneId: string, name?: string): Promise<DnsRecord[]>;
  createDnsRecord(
    zoneId: string,
    record: { type: string; name: string; content: string; proxied: boolean; comment: string },
  ): Promise<{ id: string }>;
  deleteDnsRecord(zoneId: string, id: string): Promise<void>;
  createTunnel(name: string): Promise<{ id: string; token: string; hostname: string }>;
  deleteTunnel(id: string): Promise<void>;
  createHostnameCname(zoneId: string, hostname: string, tunnelId: string): Promise<{ id: string }>;
  getTunnel(id: string): Promise<{ id: string; name: string } | null>;
}

export interface DnsRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  comment?: string;
  proxied?: boolean;
}

export interface MailtrapClient {
  listSendingDomains(): Promise<{ id: string; domain_name: string }[]>;
  createSendingDomain(domain: string): Promise<{
    id: string;
    domain_name: string;
    dns_records: unknown[];
    dns_verified: boolean;
    compliance_status: string;
  }>;
  getSendingDomain(id: string): Promise<{
    id: string;
    domain_name: string;
    dns_verified: boolean;
    compliance_status: string;
  } | null>;
  deleteSendingDomain(id: string): Promise<void>;
  createInboundFolder(name: string): Promise<{ id: string }>;
  listInboundFolders(): Promise<{ id: string; name: string }[]>;
  createWebhook(folderId: string, url: string): Promise<{ id: string; secret: string }>;
  listWebhooks(): Promise<{ id: string; url: string }[]>;
  deleteWebhook(id: string): Promise<void>;
  deleteInboundFolder(id: string): Promise<void>;
}
