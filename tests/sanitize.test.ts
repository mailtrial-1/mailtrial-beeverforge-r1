import { describe, it, expect } from "vitest";
import { sanitizeHtmlBody, snippet } from "../src/lib/sanitize";

describe("sanitizeHtmlBody", () => {
  it("strips script tags entirely", () => {
    const out = sanitizeHtmlBody('<p>hi</p><script>alert(1)</script>');
    expect(out.html).not.toContain("script");
    expect(out.html).not.toContain("alert");
  });

  it("strips event handler attributes", () => {
    const out = sanitizeHtmlBody('<img src="x" onerror="alert(1)">');
    expect(out.html).not.toContain("onerror");
  });

  it("strips javascript: URLs", () => {
    const out = sanitizeHtmlBody('<a href="javascript:alert(1)">x</a>');
    expect(out.html).not.toContain("javascript:");
  });

  it("keeps safe links but forces rel/target", () => {
    const out = sanitizeHtmlBody('<a href="https://example.com">x</a>');
    expect(out.html).toContain("https://example.com");
    expect(out.html).toContain('rel="noopener noreferrer"');
    expect(out.html).toContain('target="_blank"');
  });

  it("generates a plain-text fallback with newlines", () => {
    const out = sanitizeHtmlBody("<p>line one</p><p>line two</p>");
    expect(out.text).toContain("line one");
    expect(out.text).toContain("line two");
    expect(out.text).not.toContain("<p>");
  });

  it("strips iframes and style tags", () => {
    const out = sanitizeHtmlBody('<iframe src="x"></iframe><style>*{}</style>');
    expect(out.html).not.toContain("iframe");
    expect(out.html).not.toContain("style");
  });
});

describe("snippet", () => {
  it("collapses whitespace", () => {
    expect(snippet("hello\n   world   test")).toBe("hello world test");
  });
  it("truncates long text", () => {
    const s = snippet("a".repeat(300), 160);
    expect(s.length).toBe(161);
    expect(s.endsWith("…")).toBe(true);
  });
});