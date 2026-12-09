export interface Manifest {
  slug: string;
  created_at: string;
  sending_domain_id?: string;
  sending_domain_name?: string;
  dns_record_ids: string[];
  tunnel_id?: string;
  tunnel_name?: string;
  cname_record_id?: string;
  inbound_folder_id?: string;
  inbox_ids: string[];
  webhook_id?: string;
}

export function emptyManifest(slug: string): Manifest {
  return {
    slug,
    created_at: new Date().toISOString(),
    dns_record_ids: [],
    inbox_ids: [],
  };
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(slug) && slug.length <= 63 && slug.length >= 1;
}

export function sendingDomainFor(slug: string, base: string): string {
  return `${slug}.${base}`;
}

export function appHostnameFor(slug: string, base: string): string {
  return `app-${slug}.${base}`;
}

export function tunnelNameFor(slug: string): string {
  return `mailtrial-${slug}`;
}

export function inboundFolderNameFor(slug: string): string {
  return `mailtrial-${slug}`;
}

export function dnsComment(slug: string): string {
  return `mailtrial:${slug}`;
}

export interface DnsRecordInput {
  type: string;
  name: string;
  value: string;
}

export function normalizeDnsRecord(r: any): DnsRecordInput {
  const type = String(r.record_type ?? r.type ?? "").toUpperCase();
  const name = String(r.host ?? r.name ?? r.record ?? "");
  const value = String(r.record_value ?? r.value ?? r.data ?? "");
  return { type, name, value };
}
