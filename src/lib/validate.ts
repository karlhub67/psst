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

export function tokenize(input: string): string[] {
  return Array.from(new Set(input.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)));
}
