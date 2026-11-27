import type { Stage } from "@/lib/stages";

export const STAGE_LABEL: Record<Stage, string> = {
  new_lead: "New Lead",
  researched: "Researched",
  qualified: "Qualified",
  contact_identified: "Contact Identified",
  proposal_ready: "Proposal Ready",
  contacted: "Contacted",
  follow_up: "Follow-up",
  meeting_scheduled: "Meeting Scheduled",
  negotiation: "Negotiation",
  won: "Won",
  lost: "Lost",
};

export const WEB_STATUS: Record<string, { label: string; cls: string }> = {
  none: { label: "Sin web", cls: "bg-bad-soft text-bad" },
  outdated: { label: "Desactualizada", cls: "bg-warn-soft text-warn" },
  poor: { label: "Deficiente", cls: "bg-warn-soft text-warn" },
  ok: { label: "Correcta", cls: "bg-good-soft text-good" },
  unknown: { label: "Sin analizar", cls: "bg-sunken text-muted" },
};

export const EMAIL_STATUS: Record<string, { label: string; cls: string }> = {
  verified: { label: "Verificado", cls: "bg-good-soft text-good" },
  risky: { label: "Riesgoso", cls: "bg-warn-soft text-warn" },
  guess: { label: "Supuesto", cls: "bg-warn-soft text-warn" },
  unverified: { label: "Sin verificar", cls: "bg-sunken text-muted" },
  invalid: { label: "Inválido", cls: "bg-bad-soft text-bad" },
};

export function tierChip(score: number) {
  if (score >= 85) return { label: "Máxima", cls: "bg-grad-brand text-white" };
  if (score >= 70) return { label: "Muy interesante", cls: "bg-accent-soft text-accent" };
  if (score >= 50) return { label: "Potencial", cls: "bg-sunken text-fg" };
  return { label: "Baja", cls: "bg-sunken text-faint" };
}

/** Static FX to USD for pipeline totals. Estimates — update in one place. */
export const FX_TO_USD: Record<string, number> = { USD: 1, COP: 1 / 4000, EUR: 1.08, GBP: 1.27, CAD: 0.73, AUD: 0.66, CHF: 1.13, SGD: 0.74, AED: 0.27, MXN: 0.055, NZD: 0.6 };
export const toUsd = (v: number | null | undefined, cur = "USD") => (v ? v * (FX_TO_USD[cur] ?? 1) : 0);

export const money = (n: number, cur = "USD") =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(n);

export function relDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  const days = Math.round((date.getTime() - Date.now()) / 86400_000);
  const rtf = new Intl.RelativeTimeFormat("es", { numeric: "auto" });
  if (Math.abs(days) < 1) {
    const h = Math.round((date.getTime() - Date.now()) / 3600_000);
    return Math.abs(h) < 1 ? "ahora" : rtf.format(h, "hour");
  }
  if (Math.abs(days) < 45) return rtf.format(days, "day");
  return date.toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });
}

export const shortDate = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleDateString("es-CO", { day: "numeric", month: "short" }) : "—";

export const STAGE_COLOR: Record<Stage, string> = {
  new_lead: "var(--st-new)",
  researched: "var(--st-research)",
  qualified: "var(--st-qualified)",
  contact_identified: "var(--st-contact)",
  proposal_ready: "var(--st-proposal)",
  contacted: "var(--st-contacted)",
  follow_up: "var(--st-follow)",
  meeting_scheduled: "var(--st-meeting)",
  negotiation: "var(--st-negotiation)",
  won: "var(--st-won)",
  lost: "var(--st-lost)",
};

/** Deterministic hue for company avatars. */
export function avatarHue(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s&]/gu, " ").split(/\s+/).filter((w) => w.length > 1 || /\d/.test(w));
  return ((words[0]?.[0] ?? "?") + (words[1]?.[0] ?? "")).toUpperCase();
}

export function scoreColor(score: number): string {
  return score >= 85 ? "var(--accent)" : score >= 70 ? "var(--st-proposal)" : score >= 50 ? "var(--st-follow)" : "var(--st-lost)";
}
