"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Mail, MessageCircle, Briefcase, Repeat, Copy } from "lucide-react";
import { approveMessage, saveMessage, sendMessage } from "@/app/actions";
import { relDate } from "@/lib/ui";

type M = { id: string; channel: string; language: string; subject: string | null; body: string; toAddress: string | null; status: string; sentAt: string | null; sentVia: string | null; generatedBy: string };
const ICON = { email: Mail, whatsapp: MessageCircle, linkedin: Briefcase, followup: Repeat } as const;
const LABEL: Record<string, string> = { email: "Correo", whatsapp: "WhatsApp", linkedin: "LinkedIn", followup: "Seguimiento" };

export function MessageCard({ m, smtp, phone, blocked }: { m: M; smtp: boolean; phone: string | null; blocked: boolean }) {
  const [subject, setSubject] = useState(m.subject ?? "");
  const [body, setBody] = useState(m.body);
  const [to, setTo] = useState(m.toAddress ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const dirty = body !== m.body || subject !== (m.subject ?? "") || to !== (m.toAddress ?? "");
  const Icon = ICON[m.channel as keyof typeof ICON] ?? Mail;
  const sent = m.status === "sent";
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => { const r = await fn(); setMsg({ ok: r.ok, text: r.ok ? r.message ?? "Hecho" : r.error ?? "Error" }); if (r.ok) router.refresh(); });
  const waNumber = (to || phone || "").replace(/[^\d]/g, "");
  const isEmail = m.channel === "email" || m.channel === "followup";
  return (
    <article className={`rounded-md border p-3 ${m.status === "approved" ? "border-good/40" : "border-line"}`}>
      <div className="mb-2 flex items-center gap-2 text-xs">
        <Icon size={14} className="text-muted" /><span className="font-medium">{LABEL[m.channel] ?? m.channel}</span>
        <span className="text-faint">{m.language.toUpperCase()} · {m.generatedBy === "ai" ? "IA" : m.generatedBy === "legacy" ? "histórico" : "plantilla"}</span>
        <span className={`chip ml-auto ${sent ? "bg-good-soft text-good" : m.status === "approved" ? "bg-accent-soft text-accent" : "bg-sunken text-muted"}`}>{sent ? `Enviado ${relDate(m.sentAt)}` : m.status === "approved" ? "Aprobado" : "Borrador"}</span>
      </div>
      <input aria-label="Destinatario" className="input mb-1.5" value={to} onChange={(e) => setTo(e.target.value)} placeholder={isEmail ? "correo@empresa.com" : m.channel === "whatsapp" ? "+57..." : "URL de perfil"} disabled={sent} />
      {isEmail && <input aria-label="Asunto" className="input mb-1.5 font-medium" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={sent} />}
      <textarea aria-label="Mensaje" className="input min-h-40 font-[inherit] leading-relaxed" value={body} onChange={(e) => setBody(e.target.value)} disabled={sent} />
      <div className="mt-1 flex justify-between text-[11px] text-faint"><span>{body.split(/\s+/).filter(Boolean).length} palabras</span>{sent && m.sentVia && <span>vía {m.sentVia}</span>}</div>
      {!sent && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {dirty && <button className="btn" disabled={pending} onClick={() => run(() => saveMessage(m.id, isEmail ? subject : null, body, to))}>Guardar cambios</button>}
          {!dirty && m.status === "draft" && <button className="btn-primary" disabled={pending || blocked} onClick={() => run(() => approveMessage(m.id, true))}>Aprobar</button>}
          {!dirty && m.status === "approved" && (
            <>
              {isEmail && smtp && <button className="btn-primary" disabled={pending || blocked} onClick={() => { if (confirm(`¿Enviar este correo a ${to}?`)) run(() => sendMessage(m.id, "smtp")); }}>Enviar correo</button>}
              {m.channel === "whatsapp" && waNumber && <a className="btn-primary" href={`https://wa.me/${waNumber}?text=${encodeURIComponent(body)}`} target="_blank" rel="noopener noreferrer">Abrir en WhatsApp</a>}
              {isEmail && to && !smtp && <a className="btn" href={`mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}>Abrir en mi correo</a>}
              <button className="btn" disabled={pending || blocked} onClick={() => { if (confirm("¿Confirmas que ya lo enviaste tú? Se registrará y se programará un seguimiento.")) run(() => sendMessage(m.id, "manual")); }}>Marcar enviado</button>
            </>
          )}
          <button className="btn" onClick={() => { navigator.clipboard.writeText(isEmail ? `${subject}\n\n${body}` : body); setMsg({ ok: true, text: "Copiado" }); }}><Copy size={12} />Copiar</button>
          <button className="ml-auto text-xs text-muted hover:text-bad" disabled={pending} onClick={() => run(() => approveMessage(m.id, false))}>Descartar</button>
        </div>
      )}
      {msg && <p role="status" className={`mt-1.5 text-xs ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</p>}
    </article>
  );
}
