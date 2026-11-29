"use client";
import { useState } from "react";

/** Demonstration form: validates and confirms locally, never sends or stores anything. */
export function DemoForm({ field, primary, onPrimary = "#FFFFFF", ink = "#111111", radius = 8, es }: { field: string; primary: string; onPrimary?: string; ink?: string; radius?: number; es: boolean }) {
  const [done, setDone] = useState<string | null>(null);
  const r = Math.min(radius, 14);
  const input = "mt-1.5 w-full border bg-white px-3.5 py-2.5 text-[16px] focus-visible:outline-2 focus-visible:outline-offset-1";
  const inputStyle = { borderColor: `${ink}33`, borderRadius: r, color: ink };
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setDone(String(new FormData(e.currentTarget).get("name") ?? "")); }}>
      <label className="block text-[15px] font-semibold">{es ? "Nombre" : "Name"}<input name="name" required maxLength={100} autoComplete="name" className={input} style={inputStyle} /></label>
      <label className="block text-[15px] font-semibold">{es ? "Teléfono o correo" : "Phone or email"}<input name="contact" required maxLength={120} className={input} style={inputStyle} /></label>
      <label className="block text-[15px] font-semibold">{field}<textarea name="msg" rows={4} maxLength={800} className={input} style={inputStyle} /></label>
      <div className="flex flex-wrap items-center gap-4">
        <button className="px-6 py-3 text-[15px] font-bold" style={{ background: primary, color: onPrimary, borderRadius: radius >= 28 ? 999 : radius }}>{es ? "Enviar solicitud" : "Send request"}</button>
        <p className="text-[13px] opacity-70">{es ? "Formulario de demostración: no envía ni guarda datos." : "Demo form: nothing is sent or stored."}</p>
      </div>
      {done !== null && <p role="status" className="text-[15px] font-semibold">{es ? `Gracias, ${done}. En el sitio real esta solicitud llegaría al negocio.` : `Thanks, ${done}. On the real site this request would reach the business.`}</p>}
    </form>
  );
}
