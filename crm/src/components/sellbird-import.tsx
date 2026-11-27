"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { importSellbirdFile } from "@/app/actions";

/** Upload the bridge's `--export` file: no shared secret needed, the session is the authorization. */
export function SellbirdImport() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = () =>
    file &&
    start(async () => {
      setMsg(null);
      const r = await importSellbirdFile(await file.text());
      setMsg({ ok: r.ok, text: r.ok ? r.message ?? "Importado" : r.error });
      if (r.ok) {
        setFile(null);
        if (input.current) input.current.value = "";
        router.refresh();
      }
    });
  return (
    <div className="mt-3 rounded-lg border border-line bg-panel-2 p-3">
      <p className="text-[13px] font-medium">Importar desde Sellbird</p>
      <p className="mt-0.5 text-xs text-muted">
        Sin bridge en línea: en tu equipo ejecuta <code className="kbd">node bridge/sellbird-bridge.mjs --export sellbird-export.json</code> y sube el archivo. Las empresas repetidas se fusionan, no se duplican.
      </p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <input ref={input} id="sellbird-file" type="file" accept="application/json,.json" aria-label="Archivo de exportación de Sellbird" className="text-xs file:mr-2 file:rounded-md file:border file:border-line file:bg-panel file:px-2.5 file:py-1 file:text-xs file:text-fg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <button className="btn-primary" disabled={!file || pending} onClick={run}><Upload size={14} />{pending ? "Importando…" : "Importar"}</button>
      </div>
      {msg && <p role="status" className={`mt-2 text-xs ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</p>}
    </div>
  );
}
