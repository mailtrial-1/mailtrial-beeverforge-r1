export type SubjectPrefixKind = "re" | "fwd";

export function normalizeSubject(subject: string): string {
  return subject
    .replace(/^((re|fw|fwd)\s*[:：]\s*)+/i, "")
    .replace(/^\s*(\[re(:?\d*)?\]\s*)+/i, "")
    .replace(/^\s*(re(:?\d*)?\s*)+/i, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function applySubjectPrefix(subject: string, kind: SubjectPrefixKind): string {
  const prefix = kind === "re" ? "Re:" : "Fwd:";
  if (/^(re|fw|fwd)\s*[:：]\s*/i.test(subject)) return subject;
  return `${prefix} ${subject}`;
}

export function buildReferences(opts: {
  inReplyTo?: string | null;
  references?: string | null;
}): { inReplyTo?: string; references: string } {
  const refs: string[] = [];
  if (opts.references) {
    for (const r of opts.references.split(/\s+/)) {
      if (r && !refs.includes(r)) refs.push(r);
    }
  }
  if (opts.inReplyTo && !refs.includes(opts.inReplyTo)) refs.push(opts.inReplyTo);
  return {
    inReplyTo: opts.inReplyTo ?? undefined,
    references: refs.join(" "),
  };
}

export function isMessageId(value: string): boolean {
  return /^<.*>$/.test(value);
}