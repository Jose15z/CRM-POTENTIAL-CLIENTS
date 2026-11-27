/* eslint-disable react-hooks/purity -- server component: renders once per request */
export const maxDuration = 60;
import { desc, eq, sql } from "drizzle-orm";
import { SellbirdImport } from "@/components/sellbird-import";
import { OvertureImport } from "@/components/overture-import";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { Settings } from "lucide-react";
import { PageHeader, Panel } from "@/components/ui";
import { aiConfigured, monthSpend, AI_MODEL } from "@/lib/ai/client";
import { relDate } from "@/lib/ui";

const Row = ({ label, ok, detail }: { label: string; ok: boolean; detail: string }) => (
  <li className="flex items-start justify-between gap-4 py-2 text-[13px]"><div><div className="font-medium">{label}</div><div className="text-xs text-muted">{detail}</div></div><span className={`chip shrink-0 ${ok ? "bg-good-soft text-good" : "bg-sunken text-muted"}`}>{ok ? "Configurado" : "Pendiente"}</span></li>
);

export default async function SettingsPage() {
  await requireUser();
  const db = await getDb();
  const [lastSync] = await db.select().from(schema.syncState).where(eq(schema.syncState.key, "sellbird.last_sync"));
  const [lastPoll] = await db.select().from(schema.syncState).where(eq(schema.syncState.key, "sellbird.last_poll"));
  const commands = await db.select().from(schema.syncCommands).orderBy(desc(schema.syncCommands.createdAt)).limit(10);
  const spend = await monthSpend(db);
  const usage = await db.select({ op: schema.aiUsage.operation, status: schema.aiUsage.status, n: sql<number>`count(*)::int`, cost: sql<number>`coalesce(sum(${schema.aiUsage.costUsd}),0)` }).from(schema.aiUsage).groupBy(schema.aiUsage.operation, schema.aiUsage.status);
  const [sup] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.suppressions);
  const env = process.env;
  const sync = lastSync?.value as { at?: string; stats?: Record<string, number> } | undefined;
  const poll = lastPoll?.value as { at?: string } | undefined;
  return (
    <div className="max-w-4xl fade-in">
      <PageHeader icon={Settings} eyebrow="Sistema" title="Ajustes e integraciones" sub="Estado de cada integración. Las claves se configuran como variables de entorno y nunca se muestran en el navegador." />
      <div className="space-y-4">
        <Panel title="Sellbird">
          <ul className="divide-y divide-line">
            <Row label="Secreto de sincronización" ok={(env.SELLBIRD_SYNC_SECRET ?? "").length >= 32} detail="SELLBIRD_SYNC_SECRET: el mismo valor en el CRM y en el bridge local." />
            <Row label="Última sincronización" ok={!!sync?.at} detail={sync?.at ? `${relDate(sync.at)} · ${Object.entries(sync.stats ?? {}).map(([k, v]) => `${k}: ${v}`).join(", ")}` : "El bridge aún no ha enviado datos. Ejecuta: node bridge/sellbird-bridge.mjs"} />
            <Row label="Bridge en línea" ok={!!poll?.at && Date.now() - new Date(poll.at).getTime() < 30 * 60_000} detail={poll?.at ? `Última consulta ${relDate(poll.at)}` : "Sin consultas del bridge"} />
            <Row label="Webhooks de Sellbird" ok={!!(env.SELLBIRD_WEBHOOK_SECRET || env.SELLBIRD_SYNC_SECRET)} detail="Endpoint: /api/webhooks/sellbird (firmado HMAC). Añádelo en sellbird.local.yaml → webhooks." />
          </ul>
          <SellbirdImport />
          {commands.length > 0 && <table className="mt-3 w-full text-[13px]"><thead className="text-left text-xs text-muted"><tr><th className="font-medium">Comando</th><th className="font-medium">Estado</th><th className="font-medium">Creado</th></tr></thead><tbody className="divide-y divide-line">{commands.map((c) => <tr key={c.id}><td className="py-1.5">{c.type}</td><td>{c.status}</td><td className="text-muted">{relDate(c.createdAt)}</td></tr>)}</tbody></table>}
        </Panel>
        <Panel title="Importar desde Overture Maps">
          <OvertureImport />
        </Panel>
        <Panel title="Inteligencia artificial">
          <ul className="divide-y divide-line">
            <Row label={`Anthropic (${AI_MODEL})`} ok={aiConfigured()} detail={`ANTHROPIC_API_KEY + AI_MONTHLY_BUDGET_USD (actual: ${env.AI_MONTHLY_BUDGET_USD ?? "0"} USD). Sin esto se usan plantillas sin coste.`} />
          </ul>
          <p className="mt-2 text-[13px]">Gasto este mes: <b className="tabular">${spend.toFixed(2)}</b> de ${Number(env.AI_MONTHLY_BUDGET_USD ?? 0).toFixed(2)}</p>
          {usage.length > 0 && <table className="mt-2 w-full text-[13px]"><thead className="text-left text-xs text-muted"><tr><th className="font-medium">Operación</th><th className="font-medium">Estado</th><th className="font-medium text-right">Llamadas</th><th className="font-medium text-right">Coste</th></tr></thead><tbody className="divide-y divide-line">{usage.map((u, i) => <tr key={i}><td className="py-1.5">{u.op}</td><td>{u.status}</td><td className="tabular text-right">{u.n}</td><td className="tabular text-right">${Number(u.cost).toFixed(3)}</td></tr>)}</tbody></table>}
        </Panel>
        <Panel title="Envío y contacto">
          <ul className="divide-y divide-line">
            <Row label="SMTP (envío de correo desde el CRM)" ok={!!env.SMTP_HOST} detail="SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM. Solo envía mensajes aprobados, con tu clic." />
            <Row label="Identidad del remitente" ok={!!env.SENDER_NAME} detail={`SENDER_NAME, SENDER_TITLE, SENDER_SITE (actual: ${env.SENDER_NAME ?? "por defecto"})`} />
            <Row label="URL pública" ok={!!env.PUBLIC_BASE_URL} detail="PUBLIC_BASE_URL: necesaria para incluir enlaces de demos en los mensajes." />
            <Row label="Lista de supresión" ok detail={`${sup?.n ?? 0} direcciones/teléfonos que nunca se contactan.`} />
          </ul>
        </Panel>
        <Panel title="Infraestructura">
          <ul className="divide-y divide-line">
            <Row label="Base de datos" ok={!!env.DATABASE_URL} detail={env.DATABASE_URL ? "PostgreSQL externo (DATABASE_URL)" : "PGlite local en .data/ (solo desarrollo). En producción usa Supabase/Neon."} />
            <Row label="Almacenamiento de capturas" ok={!!env.BLOB_READ_WRITE_TOKEN} detail={env.BLOB_READ_WRITE_TOKEN ? "Vercel Blob" : "Disco local public/uploads (solo desarrollo)"} />
            <Row label="Imágenes de stock (Unsplash)" ok={!!env.UNSPLASH_ACCESS_KEY} detail="UNSPLASH_ACCESS_KEY opcional: fotos con licencia y crédito para las demos." />
          </ul>
        </Panel>
      </div>
    </div>
  );
}
