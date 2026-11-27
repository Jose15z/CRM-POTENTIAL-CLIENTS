import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { STAGE_LABEL, STAGE_COLOR, WEB_STATUS, EMAIL_STATUS, tierChip, avatarHue, initials, scoreColor } from "@/lib/ui";
import type { Stage } from "@/lib/stages";

export function PageHeader({ title, sub, actions, icon: Icon, eyebrow }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode; icon?: LucideIcon; eyebrow?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-start gap-3">
        {Icon && (
          <div className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-panel text-accent shadow-sm">
            <Icon size={19} strokeWidth={1.8} />
          </div>
        )}
        <div>
          {eyebrow && <p className="mb-0.5 text-[11px] font-semibold tracking-[0.08em] text-faint uppercase">{eyebrow}</p>}
          <h1 className="h-page">{title}</h1>
          {sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const TONE: Record<string, { fg: string; bg: string }> = {
  accent: { fg: "text-accent", bg: "bg-accent-soft" },
  good: { fg: "text-good", bg: "bg-good-soft" },
  warn: { fg: "text-warn", bg: "bg-warn-soft" },
  bad: { fg: "text-bad", bg: "bg-bad-soft" },
  neutral: { fg: "text-muted", bg: "bg-sunken" },
};

export function Stat({ label, value, hint, href, tone = "neutral", icon: Icon, spark }: { label: string; value: React.ReactNode; hint?: string; href?: string; tone?: "good" | "warn" | "bad" | "accent" | "neutral"; icon?: LucideIcon; spark?: number[] }) {
  const t = TONE[tone];
  const body = (
    <div className="flex h-full flex-col gap-2 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        {Icon && (
          <span className={`grid size-7 place-items-center rounded-lg ${t.bg} ${t.fg}`}>
            <Icon size={14} strokeWidth={2} />
          </span>
        )}
      </div>
      <div className="flex items-end justify-between gap-2">
        <div className="tabular text-[26px] leading-none font-semibold tracking-tight">{value}</div>
        {spark && spark.some((v) => v > 0) && <Sparkline values={spark} />}
      </div>
      {hint && <div className="text-[11px] text-faint">{hint}</div>}
    </div>
  );
  return href ? (
    <Link href={href} className="card card-hover block">
      {body}
    </Link>
  ) : (
    <div className="card">{body}</div>
  );
}

/** Single-series trend line; identity is given by the tile title, so no legend. */
export function Sparkline({ values, width = 72, height = 26 }: { values: number[]; width?: number; height?: number }) {
  const max = Math.max(...values, 1);
  const step = width / Math.max(values.length - 1, 1);
  const pts = values.map((v, i) => [i * step, height - 2 - (v / max) * (height - 4)] as const);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="shrink-0 overflow-visible">
      <path d={`${d} L${width},${height} L0,${height} Z`} fill="var(--chart-1)" opacity={0.1} />
      <path d={d} fill="none" stroke="var(--chart-1)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r={2.5} fill="var(--chart-1)" stroke="var(--panel)" strokeWidth={1.5} />
    </svg>
  );
}

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const h = avatarHue(name);
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-lg font-semibold text-white"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38), background: `linear-gradient(135deg, oklch(0.62 0.13 ${h}), oklch(0.5 0.15 ${(h + 40) % 360}))` }}
    >
      {initials(name)}
    </span>
  );
}

export function ScoreRing({ score, size = 44, stroke = 4 }: { score: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} aria-label={`Score ${score} de 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sunken)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={scoreColor(score)} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} />
      </svg>
      <span className="tabular absolute font-semibold" style={{ fontSize: Math.round(size * 0.3) }}>{score}</span>
    </span>
  );
}

export function StageChip({ stage }: { stage: Stage }) {
  return (
    <span className={`chip border border-line bg-panel text-fg ${stage === "lost" ? "text-faint" : ""}`}>
      <span className="size-1.5 rounded-full" style={{ background: STAGE_COLOR[stage] }} />
      {STAGE_LABEL[stage]}
    </span>
  );
}

export function WebChip({ status }: { status: string }) {
  const s = WEB_STATUS[status] ?? WEB_STATUS.unknown;
  return <span className={`chip ${s.cls}`}>{s.label}</span>;
}

export function EmailChip({ status }: { status: string }) {
  const s = EMAIL_STATUS[status] ?? EMAIL_STATUS.unverified;
  return <span className={`chip ${s.cls}`}>{s.label}</span>;
}

export function ScoreBadge({ score }: { score: number }) {
  const t = tierChip(score);
  return (
    <span className="inline-flex items-center gap-2">
      <span className="relative h-1.5 w-12 overflow-hidden rounded-full bg-sunken">
        <span className="grow-x absolute inset-y-0 left-0 rounded-full" style={{ width: `${score}%`, background: scoreColor(score) }} />
      </span>
      <span className="tabular w-6 text-right font-semibold">{score}</span>
      <span className={`chip ${t.cls}`}>{t.label}</span>
    </span>
  );
}

export function Panel({ title, action, children, className = "", icon: Icon, flush = false }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string; icon?: LucideIcon; flush?: boolean }) {
  return (
    <section className={`card overflow-hidden ${className}`}>
      {title && (
        <div className="flex items-center justify-between gap-2 border-b border-line bg-panel-2 px-4 py-3">
          <h2 className="section-title flex items-center gap-2">
            {Icon && <Icon size={14} className="text-faint" strokeWidth={2} />}
            {title}
          </h2>
          {action}
        </div>
      )}
      <div className={flush ? "" : "p-4"}>{children}</div>
    </section>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-3 grid size-11 place-items-center rounded-xl border border-line bg-sunken text-faint">
        <Icon size={18} strokeWidth={1.8} />
      </div>
      <p className="text-[13px] font-medium">{title}</p>
      {children && <div className="mt-1 max-w-sm text-xs text-muted">{children}</div>}
    </div>
  );
}
