const HOSTS = {
  facebook: ["facebook.com", "fb.com"],
  instagram: ["instagram.com"],
  tiktok: ["tiktok.com"],
} as const;

export type SocialSite = keyof typeof HOSTS;

/** Empty is valid (fields are optional). Otherwise must be an https URL on the right domain. */
export function validSocialUrl(value: string, site: SocialSite): boolean {
  const v = value.trim();
  if (!v) return true;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    return HOSTS[site].some((d) => host === d || host.endsWith("." + d));
  } catch {
    return false;
  }
}

/** Same rules as the server: lower-case, accents removed (José -> jose), punctuation and extra spaces ignored. */
export function tokenize(input: string): string[] {
  const folded = input.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[ßæœøđłðþı]/g, (c) => ({ "ß": "ss", "æ": "ae", "œ": "oe", "ø": "o", "đ": "d", "ł": "l", "ð": "d", "þ": "th", "ı": "i" })[c] ?? c);
  return Array.from(new Set(folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean)));
}
