import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { loadDemoForViewer } from "@/lib/demos/access";
import { previewKey } from "@/lib/demos/generate";
import { DemoSite } from "@/components/demo-site";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function DemoPage({ params, searchParams }: PageProps<"/d/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const k = typeof sp.k === "string" ? sp.k : null;
  const d = await loadDemoForViewer(token, k);
  if (!d) notFound();
  if (d.legacyPath) {
    return (
      <div className="flex h-dvh flex-col">
        <div className="bg-neutral-900 px-4 py-1.5 text-center text-xs text-neutral-200">Concepto de propuesta · no es el sitio oficial del negocio</div>
        <iframe title="Demo" src={`/d/${token}/legacy?k=${encodeURIComponent(previewKey(token))}`} className="w-full flex-1 border-0" />
      </div>
    );
  }
  if (!d.spec) notFound();
  const page = typeof sp.p === "string" ? sp.p : "inicio";
  return <DemoSite spec={d.spec} page={page} token={token} k={k} />;
}
