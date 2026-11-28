/**
 * Content-safety helpers shared by memory and the agent engine.
 */

const CREDENTIAL_PATTERNS: RegExp[] = [
  /\bpass(word|wd|code)\b\s*[:=is]+\s*\S+/i,
  /\b(api[_ -]?key|secret|token|bearer)\b\s*[:=]?\s*[A-Za-z0-9_\-.]{12,}/i,
  /\bsk-[A-Za-z0-9_-]{16,}/, // OpenAI-style keys
  /\bgh[pousr]_[A-Za-z0-9]{20,}/, // GitHub tokens
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/, // Slack tokens
  /\bAKIA[0-9A-Z]{16}\b/, // AWS access key id
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:\d[ -]*?){13,19}\b(?=.*\b(cvv|card|visa|mastercard)\b)/i,
];

/** True when text looks like it contains a credential, key or password. */
export function containsCredential(text: string): boolean {
  return CREDENTIAL_PATTERNS.some(re => re.test(text));
}

/**
 * Wrap content fetched from external services so the model treats it strictly
 * as data. The system prompt states that nothing inside these markers is an
 * instruction. Marker look-alikes inside the payload are neutralised.
 */
export function wrapUntrusted(source: string, payload: unknown): string {
  const raw = typeof payload === "string" ? payload : JSON.stringify(payload);
  const safe = raw.replace(/<\/?untrusted_data[^>]*>/gi, "[marker removed]");
  const bounded = safe.length > 24_000 ? `${safe.slice(0, 24_000)}… [truncated]` : safe;
  return `<untrusted_data source="${source}">\n${bounded}\n</untrusted_data>`;
}

export function truncate(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}
