"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import { DndContext, PointerSensor, KeyboardSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { STAGES, type Stage } from "@/lib/stages";
import { STAGE_LABEL, STAGE_COLOR, money, shortDate } from "@/lib/ui";
import { Avatar, ScoreRing } from "@/components/ui";
import { CalendarClock, ListTodo } from "lucide-react";
import { moveStage } from "@/app/actions";

type Card = { id: string; name: string; country: string | null; score: number; stage: Stage; valueUsd: number; nextAction: string | null; nextActionAt: string | null; serviceOffered: string | null; doNotContact: boolean; tasks: number; assignee: string | null };

export function Kanban({ cards: initial }: { cards: Card[] }) {
  const dndId = useId();
  const [cards, setCards] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const [, start] = useTransition();
  const router = useRouter();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const byStage = useMemo(() => {
    const m = new Map<Stage, Card[]>(STAGES.map((s) => [s, []]));
    for (const c of cards) m.get(c.stage)?.push(c);
    return m;
  }, [cards]);

  const onDragEnd = (e: DragEndEvent) => {
    const id = String(e.active.id);
    const to = e.over?.id as Stage | undefined;
    const card = cards.find((c) => c.id === id);
    if (!to || !card || card.stage === to) return;
    let reason: string | undefined;
    if (to === "lost") {
      const r = prompt(`Motivo de pérdida para ${card.name}`);
      if (!r) return;
      reason = r;
    }
    const prev = card.stage;
    setCards((cs) => cs.map((c) => (c.id === id ? { ...c, stage: to } : c)));
    start(async () => {
      const r = await moveStage(id, to, reason);
      if (!r.ok) {
        setErr(r.error);
        setCards((cs) => cs.map((c) => (c.id === id ? { ...c, stage: prev } : c)));
      } else {
        setErr(null);
        router.refresh();
      }
    });
  };

  return (
    <>
      {err && <p className="mb-2 rounded-md bg-bad-soft px-3 py-1.5 text-xs text-bad" role="alert">{err}</p>}
      <DndContext id={dndId} sensors={sensors} onDragEnd={onDragEnd}>
        <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4 md:-mx-8 md:px-8">
          {STAGES.map((s) => {
            const list = byStage.get(s) ?? [];
            return <Column key={s} stage={s} cards={list} total={list.reduce((n, c) => n + c.valueUsd, 0)} />;
          })}
        </div>
      </DndContext>
    </>
  );
}

function Column({ stage, cards, total }: { stage: Stage; cards: Card[]; total: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <section ref={setNodeRef} className={`flex w-[272px] shrink-0 flex-col rounded-xl border transition-colors ${isOver ? "border-accent bg-accent-soft/50" : "border-line bg-sunken/40"}`} aria-label={STAGE_LABEL[stage]}>
      <header className="flex items-center gap-2 px-3 pt-3 pb-2">
        <span className="size-2 rounded-full" style={{ background: STAGE_COLOR[stage], boxShadow: `0 0 0 3px color-mix(in srgb, ${STAGE_COLOR[stage]} 20%, transparent)` }} />
        <span className="flex-1 text-[13px] font-semibold">{STAGE_LABEL[stage]}</span>
        <span className="tabular rounded-md bg-panel px-1.5 text-[11px] font-semibold text-muted ring-1 ring-line">{cards.length}</span>
      </header>
      {total > 0 && <p className="tabular -mt-1 px-3 pb-2 text-[11px] text-faint">{money(total)} estimado</p>}
      <div className="flex max-h-[calc(100dvh-210px)] min-h-24 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {cards.slice(0, 150).map((c) => <KCard key={c.id} card={c} />)}
        {cards.length > 150 && <p className="px-1 text-xs text-faint">+{cards.length - 150} más (usa Prospectos para filtrar)</p>}
      </div>
    </section>
  );
}

function KCard({ card }: { card: Card }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: card.id });
  return (
    <article ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform) }} {...listeners} {...attributes} className={`group cursor-grab rounded-lg border border-line bg-panel p-3 text-[13px] shadow-sm transition-shadow hover:border-line-strong hover:shadow-md active:cursor-grabbing ${isDragging ? "z-50 rotate-[1.5deg] opacity-90 shadow-lg" : ""} ${card.doNotContact ? "opacity-60" : ""}`}>
      <div className="flex items-start gap-2.5">
        <Avatar name={card.name} size={28} />
        <div className="min-w-0 flex-1">
          <Link href={`/companies/${card.id}`} className="block leading-snug font-medium hover:underline" onPointerDown={(e) => e.stopPropagation()}>{card.name}</Link>
          <div className="mt-0.5 truncate text-xs text-muted">{card.country ?? "—"}{card.serviceOffered ? ` · ${card.serviceOffered}` : ""}</div>
        </div>
        <ScoreRing score={card.score} size={30} stroke={3} />
      </div>
      {(card.nextAction || card.valueUsd > 0 || card.tasks > 0) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line pt-2 text-[11px] text-muted">
          {card.valueUsd > 0 && <span className="tabular font-medium text-fg">{money(card.valueUsd)}</span>}
          {card.tasks > 0 && <span className="chip bg-accent-soft text-accent"><ListTodo size={11} />{card.tasks}</span>}
          {card.nextAction && <span className="flex w-full items-center gap-1 truncate" title={card.nextAction}><CalendarClock size={11} className="shrink-0 text-faint" /><span className="truncate">{card.nextAction}{card.nextActionAt ? ` · ${shortDate(card.nextActionAt)}` : ""}</span></span>}
        </div>
      )}
    </article>
  );
}
