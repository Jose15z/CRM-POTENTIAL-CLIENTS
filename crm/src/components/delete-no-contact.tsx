"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteWithoutContact } from "@/app/actions";

/** Two-step inline confirmation (no browser dialog), sends the count the user saw. */
export function DeleteNoContact({ count, pendingSearch }: { count: number; pendingSearch: number }) {
  const [armed, setArmed] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const run = () =>
    start(async () => {
      const r = await deleteWithoutContact(count);
      setMsg({ ok: r.ok, text: r.ok ? r.message ?? "Eliminadas" : r.error });
      setArmed(false);
      if (r.ok) router.refresh();
    });
  return (
    <div className="card mb-3 flex flex-wrap items-center gap-2 p-3 text-[13px]">
      <p className="mr-auto">
        <b className="tabular">{count}</b> empresas sin ningún contacto (ni email, teléfono, redes ni persona), en etapa nueva o investigada y sin búsqueda pendiente.
        {pendingSearch > 0 && <span className="text-muted"> {pendingSearch} aún esperan la búsqueda de contactos y no se incluyen.</span>}
      </p>
      {msg && <span role="status" className={msg.ok ? "text-good" : "text-bad"}>{msg.text}</span>}
      {count > 0 && !armed && <button className="btn-danger" disabled={busy} onClick={() => setArmed(true)}><Trash2 size={14} />Eliminar {count}</button>}
      {armed && (
        <>
          <span className="text-bad">¿Eliminar {count} empresas y su historial? No se puede deshacer.</span>
          <button className="btn-danger" disabled={busy} onClick={run}>{busy ? "Eliminando…" : "Sí, eliminar"}</button>
          <button className="btn" disabled={busy} onClick={() => setArmed(false)}>Cancelar</button>
        </>
      )}
    </div>
  );
}
