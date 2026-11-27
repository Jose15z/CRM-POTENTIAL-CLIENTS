/** Pure helpers for duplicate detection. */

export function normalizeName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\b(s\.?a\.?s\.?|s\.?a\.?|llc|inc|ltd|limited|gmbh|co|corp|company|the|and|y)\b\.?/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function domainOf(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    // Social profiles / directories are not the company's own domain.
    if (/(^|\.)(facebook|instagram|linkedin|google|yelp|tiktok|x|twitter|wa\.me|whatsapp|linktr)\.(com|ee|me)$/.test(host)) return null;
    return host.includes(".") ? host : null;
  } catch {
    return null;
  }
}

export function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, "");
  return digits.length >= 7 ? digits : null;
}

export function dedupeKey(input: { name: string; country?: string | null; city?: string | null; website?: string | null }): string {
  const d = domainOf(input.website);
  if (d) return `d:${d}`;
  const city = (input.city ?? "").split(",")[0];
  return `n:${normalizeName(input.name)}|${normalizeName(input.country ?? "")}|${normalizeName(city)}`;
}
