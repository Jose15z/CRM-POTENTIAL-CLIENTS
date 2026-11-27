"use client";
import { useActionState } from "react";
import { SECTORS } from "@/lib/scoring/sectors";

type R = { ok: boolean; message?: string; error?: string } | null;
type Values = Partial<Record<string, string | number | null>>;

function Field({ v, name, label, type = "text", span = 1 }: { v: (k: string) => string; name: string; label: string; type?: string; span?: number }) {
  return (
    <div className={span === 2 ? "sm:col-span-2" : ""}>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} defaultValue={v(name)} className="input" />
    </div>
  );
}

export function CompanyForm({ action, values = {}, submitLabel = "Guardar", compact = false }: { action: (prev: R, fd: FormData) => Promise<R>; values?: Values; submitLabel?: string; compact?: boolean }) {
  const [state, formAction, pending] = useActionState(action, null);
  const v = (k: string) => (values[k] ?? "") as string;
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      <Field v={v} name="name" label="Nombre *" span={2} />
      <Field v={v} name="country" label="País" />
      <Field v={v} name="city" label="Ciudad" />
      {!compact && <Field v={v} name="address" label="Dirección" span={2} />}
      <Field v={v} name="sector" label="Sector (texto)" />
      <div>
        <label className="label" htmlFor="industryKey">Industria</label>
        <select id="industryKey" name="industryKey" defaultValue={v("industryKey")} className="input"><option value="">Detectar automáticamente</option>{SECTORS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
      </div>
      <Field v={v} name="website" label="Sitio web" />
      <div>
        <label className="label" htmlFor="websiteStatus">Estado web</label>
        <select id="websiteStatus" name="websiteStatus" defaultValue={v("websiteStatus") || "unknown"} className="input"><option value="unknown">Sin analizar</option><option value="none">Sin web</option><option value="outdated">Desactualizada</option><option value="poor">Deficiente</option><option value="ok">Correcta</option></select>
      </div>
      <Field v={v} name="phone" label="Teléfono público" />
      <Field v={v} name="email" label="Correo público" type="email" />
      <div>
        <label className="label" htmlFor="language">Idioma de contacto</label>
        <select id="language" name="language" defaultValue={v("language") || "en"} className="input">{[["es", "Español"], ["en", "Inglés"], ["pt", "Portugués"], ["fr", "Francés"], ["de", "Alemán"], ["nl", "Neerlandés"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      <Field v={v} name="employees" label="Empleados (si es público)" type="number" />
      {!compact && <>
        <Field v={v} name="estimatedValue" label="Valor estimado" type="number" />
        <Field v={v} name="currency" label="Moneda (USD, COP, EUR…)" />
        <Field v={v} name="serviceOffered" label="Servicio ofrecido" span={2} />
        <Field v={v} name="assignee" label="Responsable" />
        <Field v={v} name="nextActionAt" label="Fecha próxima acción" type="date" />
        <Field v={v} name="nextAction" label="Próxima acción" span={2} />
        <div className="sm:col-span-2"><label className="label" htmlFor="description">Descripción</label><textarea id="description" name="description" defaultValue={v("description")} rows={3} className="input" /></div>
      </>}
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn-primary" disabled={pending}>{pending ? "Guardando…" : submitLabel}</button>
        {state && <span role="status" className={`text-xs ${state.ok ? "text-good" : "text-bad"}`}>{state.ok ? state.message : state.error}</span>}
      </div>
    </form>
  );
}
