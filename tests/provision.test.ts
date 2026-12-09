import { describe, it, expect } from "vitest";
import {
  isValidSlug,
  sendingDomainFor,
  appHostnameFor,
  tunnelNameFor,
  inboundFolderNameFor,
  normalizeDnsRecord,
  emptyManifest,
} from "../provision/manifest";

describe("manifest helpers", () => {
  it("validates slugs", () => {
    expect(isValidSlug("bmad")).toBe(true);
    expect(isValidSlug("bm-ad2")).toBe(true);
    expect(isValidSlug("Bad Slug")).toBe(false);
    expect(isValidSlug("-bad")).toBe(false);
    expect(isValidSlug("bad-")).toBe(false);
    expect(isValidSlug("")).toBe(false);
  });
  it("computes domains/hostnames", () => {
    expect(sendingDomainFor("bmad", "example.com")).toBe("bmad.example.com");
    expect(appHostnameFor("bmad", "example.com")).toBe("app-bmad.example.com");
    expect(tunnelNameFor("bmad")).toBe("mailtrial-bmad");
    expect(inboundFolderNameFor("bmad")).toBe("mailtrial-bmad");
  });
  it("normalizes Mailtrap dns_records", () => {
    const r = normalizeDnsRecord({
      record_type: "TXT",
      host: "@.bmad.example.com",
      value: "v=spf1 include:spf.mailtrap.io ~all",
    });
    expect(r.type).toBe("TXT");
    expect(r.name).toContain("bmad.example.com");
    expect(r.value).toContain("spf1");
  });
  it("creates empty manifest", () => {
    const m = emptyManifest("bmad");
    expect(m.slug).toBe("bmad");
    expect(m.dns_record_ids).toEqual([]);
  });
});
