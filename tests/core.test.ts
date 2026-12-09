import { describe, it, expect } from "vitest";
import { verifyWebhookSignature } from "../src/lib/webhook";
import {
  checkSendQuota,
  effectiveDailyCap,
  dayStartUtc,
} from "../src/lib/quota";

describe("verifyWebhookSignature", () => {
  const secret = "s3cret";
  const body = '{"event":"message"}';
  const good = require("node:crypto").createHmac("sha256", secret).update(body).digest("hex");

  it("accepts a valid lowercase hex signature", () => {
    expect(verifyWebhookSignature(body, good, secret)).toBe(true);
  });
  it("accepts an uppercase signature (case-insensitive)", () => {
    expect(verifyWebhookSignature(body, good.toUpperCase(), secret)).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifyWebhookSignature('{"event":"other"}', good, secret)).toBe(false);
  });
  it("rejects a wrong secret", () => {
    expect(verifyWebhookSignature(body, good, "wrong")).toBe(false);
  });
  it("rejects missing signature or secret", () => {
    expect(verifyWebhookSignature(body, "", secret)).toBe(false);
    expect(verifyWebhookSignature(body, good, "")).toBe(false);
  });
});

describe("effectiveDailyCap", () => {
  it("uses per-user cap when set", () => {
    expect(effectiveDailyCap(50, 25)).toBe(50);
  });
  it("falls back to default when null or non-positive", () => {
    expect(effectiveDailyCap(null, 25)).toBe(25);
    expect(effectiveDailyCap(0, 25)).toBe(25);
  });
});

describe("checkSendQuota", () => {
  it("allows a send under the cap (counting each recipient)", () => {
    const r = checkSendQuota(20, 3, { perUserCap: null, defaultCap: 25 });
    expect(r.allowed).toBe(true);
    expect(r.remaining).toBe(2);
  });
  it("refuses the 26th recipient", () => {
    const r = checkSendQuota(25, 1, { perUserCap: null, defaultCap: 25 });
    expect(r.allowed).toBe(false);
    expect(r.remaining).toBe(0);
    expect(r.reason).toContain("25 of 25");
  });
  it("counts multiple recipients against the cap", () => {
    const r = checkSendQuota(23, 1, { perUserCap: null, defaultCap: 25 });
    expect(r.allowed).toBe(true);
    const r2 = checkSendQuota(23, 3, { perUserCap: null, defaultCap: 25 });
    expect(r2.allowed).toBe(false);
  });
  it("respects a raised admin cap", () => {
    const r = checkSendQuota(25, 1, { perUserCap: 100, defaultCap: 25 });
    expect(r.allowed).toBe(true);
  });
  it("uses UTC midnight for reset", () => {
    expect(dayStartUtc(new Date("2026-11-08T00:00:00Z")).getUTCHours()).toBe(0);
  });
});