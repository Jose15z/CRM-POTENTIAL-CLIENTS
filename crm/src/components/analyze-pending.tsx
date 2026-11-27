"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ScanSearch, UserSearch } from "lucide-react";
import { analyzePending, findContactsPending } from "@/app/actions";

const KINDS = {
  audit: { run: analyzePending, icon: ScanSearch, label: "Analizar sitios pendientes", short: "Analizar sitios", busy: "Analizando", doneText: (n: number) => `${n} sitios analizados`, title: "Revisa cada web (respetando robots.txt) y recalcula el score" },
  contacts: { run: findContactsPending, icon: UserSearch, label: "Buscar contactos", short: "Buscar contactos", busy: "Buscando contactos", doneText: (n: number, added = 0) => `${n} webs revisadas · ${added} contactos nuevos`, title: "Lee su web (contacto, equipo, quiénes somos, aviso legal) y guarda emails, teléfonos y personas con la página de origen" },
};

/** Runs a server batch action in a loop until nothing is pending, with progress. */
export function AnalyzePending({ pending: initial, ids, kind = "audit", compact = false }: { pending: number; ids?: string[]; kind?: keyof typeof KINDS; compact?: boolean }) {
  const k = KINDS[kind];
  const [left, setLeft] = useState(initial);
  const [done, setDone] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const go = () =>
    start(async () => {
      setMsg(null);
      let total = 0;
      let added = 0;
      for (let guard = 0; guard < 300; guard++) {
        const r = await k.run(ids);
        if (!r.ok) { setMsg(r.error); return; }
        total += r.done;
        if ("added" in r && typeof r.added === "number") added += r.added;
        setDone(total);
        setLeft(r.remaining);
        if (r.remaining === 0 || r.done === 0) break;
      }
      setMsg(k.doneText(total, added));
      router.refresh();
    });
  if (!ids && left === 0 && !msg) return null;
  const Icon = k.icon;
  const text = busy ? `${k.busy}… ${done} hechos${ids ? "" : `, ${left} pendientes`}` : msg ?? (compact || ids ? k.short : `${k.label} (${left})`);
  return (
    <button type="button" className="btn" disabled={busy} onClick={go} title={k.title} aria-label={text}>
      <Icon size={14} />
      {text}
    </button>
  );
}
