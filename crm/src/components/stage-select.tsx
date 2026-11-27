"use client";
import { useRouter } from "next/navigation";
import { useTransition, useState } from "react";
import { STAGES, type Stage } from "@/lib/stages";
import { STAGE_LABEL } from "@/lib/ui";
import { moveStage } from "@/app/actions";

export function StageSelect({ companyId, stage }: { companyId: string; stage: Stage }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  return (
    <span className="inline-flex items-center gap-2">
      <select aria-label="Etapa" className="input w-auto" value={stage} disabled={pending} onChange={(e) => {
        const to = e.target.value as Stage;
        let reason: string | undefined;
        if (to === "lost") { const r = prompt("Motivo de pérdida"); if (!r) return; reason = r; }
        start(async () => { const r = await moveStage(companyId, to, reason); setErr(r.ok ? null : r.error); router.refresh(); });
      }}>
        {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
      </select>
      {err && <span className="text-xs text-bad">{err}</span>}
    </span>
  );
}
