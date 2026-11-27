import Link from "next/link";
import { STAGE_LABEL, WEB_STATUS, EMAIL_STATUS, tierChip } from "@/lib/ui";
import type { Stage } from "@/lib/stages";

export function PageHeader({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="h-page">{title}</h1>
        {sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, href, tone }: { label: string; value: React.ReactNode; hint?: string; href?: string; tone?: "good" | "warn" | "bad" | "accent" }) {
  const color = tone === "good" ? "text-good" : tone === "warn" ? "text-warn" : tone === "bad" ? "text-bad" : tone === "accent" ? "text-accent" : "text-fg";
  const body = (
    <div className="px-3.5 py-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={`tabular mt-0.5 text-xl font-semibold tracking-tight ${color}`}>{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-faint">{hint}</div>}
    </div>
  );
  return href ? <Link href={href} className="block hover:bg-sunken">{body}</Link> : body;
}

export function StageChip({ stage }: { stage: Stage }) {
  const cls = stage === "won" ? "bg-good-soft text-good" : stage === "lost" ? "bg-sunken text-faint line-through" : ["meeting_scheduled", "negotiation"].includes(stage) ? "bg-accent-soft text-accent" : "bg-sunken text-muted";
  return <span className={`chip ${cls}`}>{STAGE_LABEL[stage]}</span>;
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
    <span className="inline-flex items-center gap-1.5">
      <span className="tabular w-6 text-right font-semibold">{score}</span>
      <span className={`chip ${t.cls}`}>{t.label}</span>
    </span>
  );
}

export function Panel({ title, action, children, className = "" }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {title && (
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h2 className="section-title">{title}</h2>
          {action}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}
