import sanitizeHtml from "sanitize-html";

export interface SanitizeResult {
  html: string;
  text: string;
}

const allowedTags = [
  "p", "br", "b", "strong", "i", "em", "u", "s", "strike",
  "h1", "h2", "h3", "h4", "h5", "h6",
  "ul", "ol", "li", "blockquote", "pre", "code",
  "a", "img", "span", "div", "table", "thead", "tbody", "tr", "th", "td",
];

const allowedAttributes: Record<string, string[]> = {
  a: ["href", "title", "target", "rel"],
  img: ["src", "alt", "title", "width", "height"],
  td: ["colspan", "rowspan"],
  th: ["colspan", "rowspan"],
  "*": ["class", "dir"],
};

const allowedSchemes = ["http", "https", "mailto"];

function textFromHtml(html: string): string {
  return html
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/blockquote)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\n +/g, "\n")
    .trim();
}

export function sanitizeHtmlBody(html: string): SanitizeResult {
  const clean = sanitizeHtml(html, {
    allowedTags,
    allowedAttributes,
    allowedSchemes,
    allowedSchemesByTag: {
      img: ["http", "https", "cid"],
    },
    transformTags: {
      a: (_tagName, attribs) => {
        return {
          tagName: "a",
          attribs: {
            ...attribs,
            rel: "noopener noreferrer",
            target: "_blank",
          },
        };
      },
    },
  });
  return { html: clean, text: textFromHtml(clean) };
}

export function snippet(text: string, length = 160): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > length ? oneLine.slice(0, length).trimEnd() + "…" : oneLine;
}