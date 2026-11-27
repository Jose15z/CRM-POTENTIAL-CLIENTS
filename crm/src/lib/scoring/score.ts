import type { ScoreBreakdown } from "@/lib/db/schema";
import { findMarket } from "./markets";
import { sector as getSector } from "./sectors";

export type ScoreInput = {
  websiteStatus: string; // none | outdated | poor | ok | unknown
  /** true when the absence of a website was checked (maps + search), not just assumed */
  websiteAbsenceChecked?: boolean;
  auditIssues?: { severity: "high" | "medium" | "low" }[];
  country?: string | null;
  industryKey?: string | null;
  rating?: number | null;
  reviewsCount?: number | null;
  employees?: number | null;
  contacts: { name?: string | null; email?: string | null; emailStatus?: string; phone?: string | null; linkedin?: string | null }[];
  companyEmail?: string | null;
  companyPhone?: string | null;
  signals: { code: string; kind: string }[];
};

export const TIERS = [
  { min: 85, key: "max", label: "Prioridad máxima" },
  { min: 70, key: "high", label: "Muy interesante" },
  { min: 50, key: "potential", label: "Prospecto potencial" },
  { min: 0, key: "low", label: "Baja prioridad" },
] as const;

export function tierOf(score: number) {
  return TIERS.find((t) => score >= t.min)!;
}

/** Timing/growth signal weights. Codes match Sellbird signal codes where they overlap. */
export const TIMING_SIGNALS: Record<string, { points: number; label: string }> = {
  FUNDING_ROUND: { points: 7, label: "Ronda de financiación reciente" },
  HIRING: { points: 4, label: "Está contratando" },
  EXPANSION: { points: 5, label: "Expansión / nueva sede" },
  RUNS_ADS: { points: 4, label: "Invierte en publicidad" },
  RECENT_REVIEWS: { points: 3, label: "Reseñas recientes (actividad)" },
  NEW_BUSINESS: { points: 3, label: "Negocio recién abierto" },
  OWNER_ACTIVE: { points: 2, label: "Propietario responde reseñas" },
};

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, Math.round(n)));

/**
 * Explainable 0-100 score. Missing data earns ZERO points for its criterion
 * (never a default high), and lowers `confidence`.
 */
export function scoreCompany(input: ScoreInput): ScoreBreakdown {
  const reasons: ScoreBreakdown["reasons"] = [];
  let known = 0;

  // 1. Need for a website or redesign (30)
  let need = 0;
  const issues = input.auditIssues ?? [];
  const issuePts = issues.reduce((s, i) => s + (i.severity === "high" ? 4 : i.severity === "medium" ? 2 : 1), 0);
  let needWhy = "";
  switch (input.websiteStatus) {
    case "none":
      need = input.websiteAbsenceChecked ? 30 : 24;
      needWhy = input.websiteAbsenceChecked
        ? "Sin sitio web oficial tras verificar Maps y búsqueda"
        : "Sin sitio web registrado (ausencia no verificada)";
      break;
    case "outdated":
      need = 20 + issuePts;
      needWhy = `Sitio desactualizado; ${issues.length} problemas detectados`;
      break;
    case "poor":
      need = 18 + issuePts;
      needWhy = `Sitio con problemas de calidad; ${issues.length} problemas detectados`;
      break;
    case "ok":
      need = 4 + issuePts;
      needWhy = issues.length ? `Sitio aceptable con ${issues.length} mejoras posibles` : "Sitio en buen estado: poca necesidad";
      break;
    default:
      need = 0;
      needWhy = "Estado web sin analizar: 0 puntos hasta auditar";
  }
  need = clamp(need, 30);
  if (input.websiteStatus !== "unknown") known++;
  reasons.push({ criterion: "Necesidad web", points: need, max: 30, why: needWhy });

  // 2. Estimated economic capacity (25)
  let capacity = 0;
  const capWhy: string[] = [];
  const market = findMarket(input.country);
  if (market) {
    const p = market.tier === 1 ? 10 : market.tier === 2 ? 6 : 3;
    capacity += p;
    capWhy.push(`${market.name} (mercado nivel ${market.tier}) +${p}`);
  }
  const rc = input.reviewsCount ?? null;
  if (rc !== null) {
    const p = rc >= 200 ? 8 : rc >= 50 ? 6 : rc >= 15 ? 4 : rc > 0 ? 2 : 0;
    capacity += p;
    capWhy.push(`${rc} reseñas +${p}`);
  }
  if (input.rating != null && input.rating >= 4.3 && (rc ?? 0) >= 10) {
    capacity += 2;
    capWhy.push(`calificación ${input.rating} +2`);
  }
  if (input.employees != null) {
    const p = input.employees >= 50 ? 5 : input.employees >= 10 ? 4 : input.employees >= 3 ? 2 : 1;
    capacity += p;
    capWhy.push(`${input.employees} empleados +${p}`);
  }
  capacity = clamp(capacity, 25);
  if (capWhy.length) known++;
  reasons.push({ criterion: "Capacidad económica (estimada)", points: capacity, max: 25, why: capWhy.join(" · ") || "Sin datos de mercado, reseñas ni tamaño: 0 puntos" });

  // 3. Sector commercial potential (15)
  const sec = getSector(input.industryKey);
  const sectorPts = input.industryKey ? clamp(sec.potential, 15) : 0;
  if (input.industryKey) known++;
  reasons.push({ criterion: "Potencial del sector", points: sectorPts, max: 15, why: input.industryKey ? `${sec.label}: ${sec.potential}/15` : "Sector sin clasificar" });

  // 4. Ease of reaching the decision maker (15)
  let reach = 0;
  const reachWhy: string[] = [];
  const named = input.contacts.find((c) => c.name);
  if (named) {
    reach += 5;
    reachWhy.push("decisor identificado +5");
  }
  const best = input.contacts.reduce<string | null>((acc, c) => {
    const rank = (s?: string) => (s === "verified" ? 3 : s === "risky" || s === "guess" ? 1 : s === "unverified" ? 1 : 0);
    if (!c.email || c.emailStatus === "invalid") return acc;
    if (!acc || rank(c.emailStatus) > rank(acc)) return c.emailStatus ?? "unverified";
    return acc;
  }, null);
  if (best === "verified") {
    reach += 6;
    reachWhy.push("correo verificado +6");
  } else if (best) {
    reach += 3;
    reachWhy.push("correo sin verificar +3");
  } else if (input.companyEmail) {
    reach += 3;
    reachWhy.push("correo general publicado +3");
  }
  if (input.companyPhone || input.contacts.some((c) => c.phone)) {
    reach += 3;
    reachWhy.push("teléfono público +3");
  }
  if (input.contacts.some((c) => c.linkedin)) {
    reach += 1;
    reachWhy.push("LinkedIn +1");
  }
  reach = clamp(reach, 15);
  if (reachWhy.length) known++;
  reasons.push({ criterion: "Facilidad de contacto", points: reach, max: 15, why: reachWhy.join(" · ") || "Sin canal de contacto: 0 puntos" });

  // 5. Growth signals / buying moment (15)
  let timing = 0;
  const timingWhy: string[] = [];
  const seen = new Set<string>();
  for (const s of input.signals) {
    const def = TIMING_SIGNALS[s.code];
    if (!def || seen.has(s.code)) continue;
    seen.add(s.code);
    timing += def.points;
    timingWhy.push(`${def.label} +${def.points}`);
  }
  // Ads running + weak/no site is a strong combination.
  if (seen.has("RUNS_ADS") && ["none", "poor", "outdated"].includes(input.websiteStatus)) {
    timing += 3;
    timingWhy.push("publicidad con landing deficiente +3");
  }
  timing = clamp(timing, 15);
  if (timingWhy.length) known++;
  reasons.push({ criterion: "Señales de crecimiento", points: timing, max: 15, why: timingWhy.join(" · ") || "Sin señales de compra detectadas" });

  const total = need + capacity + sectorPts + reach + timing;
  return { need, capacity, sector: sectorPts, reachability: reach, timing, total, confidence: known / 5, reasons };
}
