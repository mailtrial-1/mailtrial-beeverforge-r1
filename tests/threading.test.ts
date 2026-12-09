import { describe, it, expect } from "vitest";
import {
  normalizeSubject,
  applySubjectPrefix,
  buildReferences,
  isMessageId,
} from "../src/lib/threading";

describe("normalizeSubject", () => {
  it("strips a single Re:", () => {
    expect(normalizeSubject("Re: Hello world")).toBe("hello world");
  });
  it("strips repeated Re:/Fwd:", () => {
    expect(normalizeSubject("Re: Fwd: Re: Hello")).toBe("hello");
  });
  it("leaves non-prefixed subject intact (lowercased)", () => {
    expect(normalizeSubject("Quarterly Report")).toBe("quarterly report");
  });
  it("strips [Re:] variant", () => {
    expect(normalizeSubject("[Re:] Hello")).toBe("hello");
  });
});

describe("applySubjectPrefix", () => {
  it("prefixes Re: once", () => {
    expect(applySubjectPrefix("Hello", "re")).toBe("Re: Hello");
  });
  it("does not double-prefix", () => {
    expect(applySubjectPrefix("Re: Hello", "re")).toBe("Re: Hello");
    expect(applySubjectPrefix("Fwd: Hello", "fwd")).toBe("Fwd: Hello");
  });
  it("prefixes Fwd:", () => {
    expect(applySubjectPrefix("Hello", "fwd")).toBe("Fwd: Hello");
  });
});

describe("buildReferences", () => {
  it("appends into existing references", () => {
    const r = buildReferences({
      inReplyTo: "<b@x>",
      references: "<a@x>",
    });
    expect(r.inReplyTo).toBe("<b@x>");
    expect(r.references).toBe("<a@x> <b@x>");
  });
  it("dedupes references", () => {
    const r = buildReferences({ inReplyTo: "<a@x>", references: "<a@x>" });
    expect(r.references).toBe("<a@x>");
  });
});

describe("isMessageId", () => {
  it("detects bracketed ids", () => {
    expect(isMessageId("<aaaa.bbbb@mail.example>")).toBe(true);
    expect(isMessageId("not-an-id")).toBe(false);
  });
});