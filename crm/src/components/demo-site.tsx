import Link from "next/link";
import type { DemoSpec } from "@/lib/db/schema";
import { DemoForm } from "./demo-form";

/** Renders a generated demo website. Colors/fonts come from the spec; no third-party branding is used. */
export function DemoSite({ spec, page, token, k }: { spec: DemoSpec; page: string; token: string; k: string | null }) {
  const current = spec.pages.find((p) => p.slug === page) ?? spec.pages[0];
  const { brand } = spec;
  const href = (slug: string) => `/d/${token}?p=${slug}${k ? `&k=${encodeURIComponent(k)}` : ""}`;
  const es = spec.language === "es";
  const font = encodeURIComponent(brand.font).replace(/%20/g, "+");
  const hero = spec.images[0];
  return (
    <div style={{ background: brand.bg, color: "#1b1b1b", fontFamily: "system-ui, sans-serif", minHeight: "100dvh", colorScheme: "light" }}>
      <link rel="stylesheet" href={`https://fonts.googleapis.com/css2?family=${font}:wght@400;600;700&display=swap`} />
      <div style={{ background: "#111", color: "#eee" }} className="px-4 py-1.5 text-center text-[12px]">{spec.disclaimer}</div>
      <header className="sticky top-0 z-10 border-b border-black/10 backdrop-blur" style={{ background: `${brand.bg}ee` }}>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3">
          <Link href={href("inicio")} style={{ fontFamily: `'${brand.font}', serif`, color: brand.primary }} className="text-xl font-bold tracking-tight">{brand.name}</Link>
          <nav className="flex flex-wrap gap-1 text-sm">
            {spec.pages.slice(1).map((p) => (
              <Link key={p.slug} href={href(p.slug)} className="rounded-full px-3 py-1.5 font-medium" style={p.slug === current.slug ? { background: brand.primary, color: "#fff" } : { color: brand.primary }}>{p.title}</Link>
            ))}
          </nav>
        </div>
      </header>
      <main>
        {current.sections.map((s, i) => {
          if (s.kind === "hero")
            return (
              <section key={i} className="relative overflow-hidden" style={{ background: brand.primary, color: "#fff" }}>
                {hero && <img src={hero.url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" />}
                <div className="relative mx-auto grid max-w-6xl gap-6 px-5 py-20 md:grid-cols-[1.4fr_1fr] md:py-28">
                  <div>
                    <p className="mb-3 text-sm uppercase tracking-[0.2em] opacity-80">{s.body}</p>
                    <h1 style={{ fontFamily: `'${brand.font}', serif` }} className="text-4xl font-bold leading-tight md:text-6xl">{s.heading}</h1>
                    <div className="mt-8 flex flex-wrap gap-3">
                      <Link href={href(spec.pages[spec.pages.length - 1].slug)} className="rounded-full px-6 py-3 font-semibold" style={{ background: brand.accent, color: "#111" }}>{spec.pages[spec.pages.length - 1].title}</Link>
                      <Link href={href(spec.pages[1].slug)} className="rounded-full border border-white/50 px-6 py-3 font-semibold">{spec.pages[1].title}</Link>
                    </div>
                  </div>
                  <div className="hidden items-end md:flex">
                    <div className="w-full rounded-2xl bg-white/10 p-5 backdrop-blur">
                      <p className="text-sm opacity-80">{es ? "Contacto directo" : "Get in touch"}</p>
                      {spec.contact.phone && <p className="mt-1 text-2xl font-semibold">{spec.contact.phone}</p>}
                      {spec.contact.address && <p className="mt-2 text-sm opacity-80">{spec.contact.address}</p>}
                    </div>
                  </div>
                </div>
              </section>
            );
          if (s.kind === "cards" || s.kind === "team" || s.kind === "steps" || s.kind === "hours")
            return (
              <section key={i} className="mx-auto max-w-6xl px-5 py-16">
                <h2 style={{ fontFamily: `'${brand.font}', serif`, color: brand.primary }} className="mb-8 text-3xl font-bold">{s.heading}</h2>
                <div className={`grid gap-5 ${s.kind === "team" ? "sm:grid-cols-2 lg:grid-cols-3" : "md:grid-cols-3"}`}>
                  {s.items?.map((it, j) => (
                    <article key={j} className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5">
                      {it.image ? <img src={it.image} alt="" className="h-44 w-full object-cover" loading="lazy" /> : <div className="h-28" style={{ background: `linear-gradient(135deg, ${brand.primary}, ${brand.accent})`, opacity: 0.85 - j * 0.15 }} />}
                      <div className="p-5">
                        <h3 className="text-lg font-semibold" style={{ color: brand.primary }}>{it.title}</h3>
                        <p className="mt-1 text-sm leading-relaxed text-neutral-600">{it.text}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            );
          if (s.kind === "cta")
            return (
              <section key={i} className="mx-auto max-w-6xl px-5 pb-16">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl p-8" style={{ background: brand.accent }}>
                  <div><h2 style={{ fontFamily: `'${brand.font}', serif` }} className="text-2xl font-bold">{s.heading}</h2>{s.body && <p className="mt-1 max-w-xl text-sm opacity-80">{s.body}</p>}</div>
                  <Link href={href(spec.pages[spec.pages.length - 1].slug)} className="rounded-full px-6 py-3 font-semibold text-white" style={{ background: brand.primary }}>{es ? "Empezar" : "Start"}</Link>
                </div>
              </section>
            );
          if (s.kind === "form") return <section key={i} className="mx-auto max-w-3xl px-5 py-16"><h2 style={{ fontFamily: `'${brand.font}', serif`, color: brand.primary }} className="mb-6 text-3xl font-bold">{s.heading}</h2><DemoForm field={s.body ?? ""} primary={brand.primary} es={es} /></section>;
          if (s.kind === "contact")
            return (
              <section key={i} className="mx-auto max-w-3xl px-5 pb-16 text-sm">
                <div className="grid gap-3 rounded-2xl bg-white p-6 ring-1 ring-black/5 sm:grid-cols-3">
                  <div><p className="text-neutral-500">{es ? "Teléfono" : "Phone"}</p><p className="font-medium">{spec.contact.phone ?? (es ? "Por confirmar" : "To confirm")}</p></div>
                  <div><p className="text-neutral-500">{es ? "Dirección" : "Address"}</p><p className="font-medium">{spec.contact.address ?? spec.city ?? "—"}</p></div>
                  <div><p className="text-neutral-500">{es ? "Ubicación" : "Map"}</p>{spec.contact.mapsUrl ? <a className="font-medium underline" href={spec.contact.mapsUrl} target="_blank" rel="noopener noreferrer">{es ? "Cómo llegar" : "Directions"}</a> : <p>—</p>}</div>
                </div>
              </section>
            );
          return null;
        })}
      </main>
      <footer className="border-t border-black/10 px-5 py-8 text-center text-xs text-neutral-500">
        <p>{brand.name}{spec.city ? ` · ${spec.city}` : ""}</p>
        {spec.images.length > 0 && <p className="mt-1">{spec.images.map((im, i) => <a key={i} href={im.sourceUrl} target="_blank" rel="noopener noreferrer" className="mr-2 underline">{im.credit}</a>)}</p>}
        <p className="mt-1">{spec.disclaimer}</p>
      </footer>
    </div>
  );
}
