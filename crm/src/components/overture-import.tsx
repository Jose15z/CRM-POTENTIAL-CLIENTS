"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { importOvertureChunk, finishOvertureImport } from "@/app/actions";
import { OvertureFile, OVERTURE_ATTRIBUTION } from "@/lib/discovery/overture";

const CHUNK = 40;

/** Upload a bridge/overture-export.ts file; sent in small chunks so each call fits the time limit. */
export function OvertureImport() {
  const input = useRef<HTMLInputElement>(null);
  const [data, setData] = useState<OvertureFile | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [progress, setProgress] = useState(0);
  const [pending, start] = useTransition();
  const router = useRouter();

  const pick = async (f: File | undefined) => {
    setMsg(null);
    setData(null);
    if (!f) return;
    try {
      setData(OvertureFile.parse(JSON.parse(await f.text())));
    } catch {
      setMsg({ ok: false, text: "No es una exportación válida de Overture (npx tsx bridge/overture-export.ts)." });
    }
  };

  const run = () =>
    data &&
    start(async () => {
      setMsg(null);
      let created = 0;
      let merged = 0;
      for (let i = 0; i < data.places.length; i += CHUNK) {
        const r = await importOvertureChunk({ release: data.release, area: data.area, places: data.places.slice(i, i + CHUNK) });
        if (!r.ok) {
          setMsg({ ok: false, text: `${r.error} (se importaron ${i} de ${data.places.length}; puedes volver a subir el archivo, no se duplica)` });
          return;
        }
        created += r.created;
        merged += r.merged;
        setProgress(Math.min(i + CHUNK, data.places.length));
      }
      await finishOvertureImport({ batchId: data.batchId, release: data.release, area: data.area, created, merged });
      setMsg({ ok: true, text: `${created} empresas nuevas · ${merged} existentes completadas (solo campos vacíos)` });
      setData(null);
      setProgress(0);
      if (input.current) input.current.value = "";
      router.refresh();
    });

  const count = (f: (p: OvertureFile["places"][number]) => unknown) => data?.places.filter(f).length ?? 0;
  return (
    <div>
      <p className="text-xs text-muted">
        Datos abiertos y gratis, sin clave. En tu equipo ejecuta <code className="kbd">npx tsx bridge/overture-export.ts --city Madrid</code> (opciones: <code className="kbd">--sectors clinic,law</code>, <code className="kbd">--min-confidence 0.7</code>) y sube el archivo. Completa las empresas que ya tienes (misma web, teléfono, o mismo nombre en la misma ciudad) sin sobrescribir nada.
      </p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <input ref={input} id="overture-file" type="file" accept="application/json,.json" aria-label="Archivo de exportación de Overture" className="text-xs file:mr-2 file:rounded-md file:border file:border-line file:bg-panel file:px-2.5 file:py-1 file:text-xs file:text-fg" onChange={(e) => pick(e.target.files?.[0])} />
        <button className="btn-primary" disabled={!data || pending} onClick={run}>
          <Upload size={14} />
          {pending ? `Importando… ${progress}/${data?.places.length ?? 0}` : "Importar"}
        </button>
      </div>
      {data && !pending && (
        <p className="mt-2 text-xs">
          {data.area} · versión {data.release}: <b>{data.places.length}</b> negocios · {count((p) => p.website)} con web · {count((p) => p.phone)} con teléfono · {count((p) => p.email)} con email
        </p>
      )}
      {msg && <p role="status" className={`mt-2 text-xs ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</p>}
      <p className="mt-2 text-[11px] text-muted">{OVERTURE_ATTRIBUTION} · CDLA-Permissive-2.0 / ODbL</p>
    </div>
  );
}
