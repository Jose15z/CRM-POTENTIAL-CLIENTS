import { and, eq, inArray, sql } from "drizzle-orm";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { KanbanSquare } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { Kanban } from "@/components/kanban";
import { toUsd } from "@/lib/ui";

export default async function PipelinePage({ searchParams }: PageProps<"/pipeline">) {
  const user = await requireUser();
  const sp = await searchParams;
  const db = await getDb();
  const C = schema.companies;
  const showLost = sp.lost === "1";
  const rows = await db
    .select({ id: C.id, name: C.name, country: C.country, score: C.score, stage: C.stage, estimatedValue: C.estimatedValue, currency: C.currency, nextAction: C.nextAction, nextActionAt: C.nextActionAt, serviceOffered: C.serviceOffered, doNotContact: C.doNotContact, assignee: C.assignee })
    .from(C)
    .where(and(eq(C.ownerId, user.uid), showLost ? sql`true` : sql`${C.stage} <> 'lost' or ${C.updatedAt} > now() - interval '14 days'`))
    .orderBy(sql`${C.score} desc`)
    .limit(1500);
  const ids = rows.map((r) => r.id);
  const open = ids.length ? await db.select({ companyId: schema.tasks.companyId, n: sql<number>`count(*)::int` }).from(schema.tasks).where(and(inArray(schema.tasks.companyId, ids), eq(schema.tasks.status, "open"))).groupBy(schema.tasks.companyId) : [];
  const taskCount = new Map(open.map((o) => [o.companyId, Number(o.n)]));
  return (
    <div className="fade-in">
      <PageHeader icon={KanbanSquare} eyebrow="Ventas" title="Pipeline" sub="Arrastra las tarjetas entre etapas; los cambios se guardan al soltar." actions={<a className="btn" href={showLost ? "/pipeline" : "/pipeline?lost=1"}>{showLost ? "Ocultar perdidas antiguas" : "Mostrar todas las perdidas"}</a>} />
      <Kanban cards={rows.map((r) => ({ ...r, valueUsd: Math.round(toUsd(r.estimatedValue, r.currency)), nextActionAt: r.nextActionAt?.toISOString() ?? null, tasks: taskCount.get(r.id) ?? 0 }))} />
    </div>
  );
}
