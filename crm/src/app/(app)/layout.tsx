import { and, count, eq, inArray, lte } from "drizzle-orm";
import { Sidebar } from "@/components/sidebar";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const db = await getDb();
  const ids = db.select({ id: schema.companies.id }).from(schema.companies).where(eq(schema.companies.ownerId, user.uid));
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const [[due], [drafts]] = await Promise.all([
    db.select({ n: count() }).from(schema.tasks).where(and(inArray(schema.tasks.companyId, ids), eq(schema.tasks.status, "open"), lte(schema.tasks.dueAt, end))),
    db.select({ n: count() }).from(schema.messages).where(and(inArray(schema.messages.companyId, ids), eq(schema.messages.status, "draft"))),
  ]);
  return (
    <div className="md:flex">
      <Sidebar email={user.email} counts={{ due: Number(due?.n ?? 0), drafts: Number(drafts?.n ?? 0) }} />
      <main className="min-w-0 flex-1 px-4 py-5 md:px-8 md:py-6">{children}</main>
    </div>
  );
}
