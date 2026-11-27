"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import { DndContext, PointerSensor, KeyboardSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { STAGES, type Stage } from "@/lib/stages";
import { STAGE_LABEL, money, shortDate } from "@/lib/ui";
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
    <section ref={setNodeRef} className={`flex w-64 shrink-0 flex-col rounded-lg border ${isOver ? "border-accent bg-accent-soft/40" : "border-line bg-sunken/50"}`} aria-label={STAGE_LABEL[stage]}>
      <header className="flex items-center justify-between px-3 py-2">
        <span className="text-[13px] font-semibold">{STAGE_LABEL[stage]}</span>
        <span className="tabular text-xs text-muted">{cards.length}{total > 0 && ` · ${money(total)}`}</span>
      </header>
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
    <article ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform) }} {...listeners} {...attributes} className={`cursor-grab rounded-md border border-line bg-panel p-2.5 text-[13px] shadow-xs active:cursor-grabbing ${isDragging ? "z-50 opacity-80 shadow-lg" : ""} ${card.doNotContact ? "opacity-60" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <Link href={`/companies/${card.id}`} className="font-medium leading-snug hover:underline" onPointerDown={(e) => e.stopPropagation()}>{card.name}</Link>
        <span className="tabular rounded bg-sunken px-1.5 text-xs font-semibold">{card.score}</span>
      </div>
      <div className="mt-0.5 truncate text-xs text-muted">{card.country ?? "—"}{card.serviceOffered ? ` · ${card.serviceOffered}` : ""}</div>
      {(card.nextAction || card.valueUsd > 0 || card.tasks > 0) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
          {card.valueUsd > 0 && <span className="tabular">{money(card.valueUsd)}</span>}
          {card.tasks > 0 && <span className="chip bg-accent-soft text-accent">{card.tasks} tareas</span>}
          {card.nextAction && <span className="w-full truncate" title={card.nextAction}>→ {card.nextAction}{card.nextActionAt ? ` · ${shortDate(card.nextActionAt)}` : ""}</span>}
        </div>
      )}
    </article>
  );
}
