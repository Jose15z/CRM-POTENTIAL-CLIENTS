import fs from "node:fs/promises";
import path from "node:path";
import { loadDemoForViewer } from "@/lib/demos/access";

/** Serves one of the original static demos (content/legacy-demos) behind the same access rules. */
export async function GET(req: Request, ctx: RouteContext<"/d/[token]/legacy">) {
  const { token } = await ctx.params;
  const d = await loadDemoForViewer(token, new URL(req.url).searchParams.get("k"));
  if (!d?.legacyPath || !/^[a-z0-9-]+$/.test(d.legacyPath)) return new Response("Not found", { status: 404 });
  const file = path.join(process.cwd(), "content", "legacy-demos", d.legacyPath, "index.html");
  let html = await fs.readFile(file, "utf8").catch(() => null);
  if (!html) return new Response("Not found", { status: 404 });
  html = html.replace("<head>", `<head><base href="/legacy-demos/${d.legacyPath}/">`);
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex, nofollow", "cache-control": "private, no-store" } });
}
