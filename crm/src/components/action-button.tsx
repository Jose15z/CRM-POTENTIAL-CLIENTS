"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type R = { ok: boolean; message?: string; error?: string };

/** Calls a bound server action; optional confirm and prompt (value passed as first arg). */
export function ActionButton({ action, label, pendingLabel, variant = "btn", confirmText, promptText, className = "" }: { action: (input?: string) => Promise<R>; label: React.ReactNode; pendingLabel?: string; variant?: "btn" | "btn-primary" | "btn-danger"; confirmText?: string; promptText?: string; className?: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<R | null>(null);
  const router = useRouter();
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <button
        type="button"
        className={variant}
        disabled={pending}
        onClick={() => {
          if (confirmText && !confirm(confirmText)) return;
          let input: string | undefined;
          if (promptText) {
            const v = prompt(promptText);
            if (v === null) return;
            input = v;
          }
          start(async () => {
            const r = await action(input);
            setMsg(r);
            if (r.ok) router.refresh();
          });
        }}
      >
        {pending ? pendingLabel ?? "…" : label}
      </button>
      {msg && <span role="status" className={`text-xs ${msg.ok ? "text-good" : "text-bad"}`}>{msg.ok ? msg.message : msg.error}</span>}
    </span>
  );
}

export function InlineForm({ action, children, submit = "Guardar" }: { action: (prev: R | null, fd: FormData) => Promise<R>; children: React.ReactNode; submit?: string }) {
  const [msg, setMsg] = useState<R | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        start(async () => {
          const r = await action(null, fd);
          setMsg(r);
          if (r.ok) { form.reset(); router.refresh(); }
        });
      }}
    >
      {children}
      <div className="flex items-center gap-2">
        <button className="btn" disabled={pending}>{pending ? "…" : submit}</button>
        {msg && !msg.ok && <span className="text-xs text-bad">{msg.error}</span>}
      </div>
    </form>
  );
}
