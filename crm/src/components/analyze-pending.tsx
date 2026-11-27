"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ScanSearch } from "lucide-react";
import { analyzePending } from "@/app/actions";

/** Audits every never-analyzed website in small server batches, with progress. */
export function AnalyzePending({ pending: initial, ids, label = "Analizar sitios pendientes" }: { pending: number; ids?: string[]; label?: string }) {
  const [left, setLeft] = useState(initial);
  const [done, setDone] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const go = () =>
    start(async () => {
      setMsg(null);
      let total = 0;
      for (let guard = 0; guard < 200; guard++) {
        const r = await analyzePending(ids);
        if (!r.ok) { setMsg(r.error); break; }
        total += r.done;
        setDone(total);
        setLeft(r.remaining);
        if (r.remaining === 0 || r.done + r.failed === 0 || (r.done === 0 && r.failed > 0)) break;
      }
      setMsg(`${total} sitios analizados`);
      router.refresh();
    });
  if (!ids && left === 0 && !msg) return null;
  return (
    <button type="button" className="btn" disabled={busy} onClick={go} title="Revisa cada web (respetando robots.txt) y recalcula el score" aria-label={busy ? `Analizando sitios: ${done} hechos, ${left} pendientes` : label}>
      <ScanSearch size={14} />
      {busy ? `Analizando… ${done} hechos, ${left} pendientes` : msg ?? `${label}${ids ? "" : ` (${left})`}`}
    </button>
  );
}
