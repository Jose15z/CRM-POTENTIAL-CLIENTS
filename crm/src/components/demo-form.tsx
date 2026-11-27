"use client";
import { useState } from "react";

/** Demonstration form: validates and confirms locally, never sends or stores anything. */
export function DemoForm({ field, primary, es }: { field: string; primary: string; es: boolean }) {
  const [done, setDone] = useState<string | null>(null);
  return (
    <form className="space-y-3 rounded-2xl bg-white p-6 ring-1 ring-black/5" onSubmit={(e) => { e.preventDefault(); const n = String(new FormData(e.currentTarget).get("name") ?? ""); setDone(n); }}>
      <p className="rounded-lg bg-neutral-100 px-3 py-2 text-xs text-neutral-600">{es ? "Formulario de demostración: no envía ni guarda datos." : "Demo form: nothing is sent or stored."}</p>
      <label className="block text-sm">{es ? "Nombre" : "Name"}<input name="name" required maxLength={100} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2" /></label>
      <label className="block text-sm">{es ? "Teléfono o correo" : "Phone or email"}<input name="contact" required maxLength={120} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2" /></label>
      <label className="block text-sm">{field}<textarea name="msg" rows={3} maxLength={800} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2" /></label>
      <button className="rounded-full px-6 py-2.5 font-semibold text-white" style={{ background: primary }}>{es ? "Enviar solicitud" : "Send request"}</button>
      {done !== null && <p role="status" className="text-sm text-green-700">{es ? `Gracias, ${done}. En el sitio real esta solicitud llegaría al negocio.` : `Thanks, ${done}. On the real site this request would reach the business.`}</p>}
    </form>
  );
}
