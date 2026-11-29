import Link from "next/link";
import { createHash } from "node:crypto";
import type { CSSProperties, ReactNode } from "react";
import type { DemoSpec } from "@/lib/db/schema";
import { googleFontsHref, onColor, pickStyle, type DemoStyle } from "@/lib/demos/design";
import { DemoForm } from "./demo-form";

type Section = DemoSpec["pages"][number]["sections"][number];

/** A small generative emblem: 3×3 cells of squares and arcs, unique per business. */
function Mark({ cells, colors, size = 120, label, className }: { cells: number[]; colors: string[]; size?: number; label?: string; className?: string }) {
  const u = 100 / 3;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {cells.map((v, i) => {
        const x = (i % 3) * u;
        const y = Math.floor(i / 3) * u;
        const fill = colors[(i + v) % colors.length];
        const r = (i * 90) % 360;
        const c = `${x + u / 2} ${y + u / 2}`;
        if (v === 0) return null;
        if (v === 1) return <rect key={i} x={x} y={y} width={u} height={u} fill={fill} />;
        if (v === 2) return <path key={i} d={`M${x} ${y} h${u} a${u} ${u} 0 0 1 ${-u} ${u} z`} fill={fill} transform={`rotate(${r} ${c})`} />;
        if (v === 3) return <circle key={i} cx={x + u / 2} cy={y + u / 2} r={u / 2} fill={fill} />;
        if (v === 4) return <path key={i} d={`M${x} ${y + u / 2} a${u / 2} ${u / 2} 0 0 1 ${u} 0 v${u / 2} h${-u} z`} fill={fill} transform={`rotate(${r} ${c})`} />;
        return <rect key={i} x={x + u / 4} y={y + u / 4} width={u / 2} height={u / 2} fill={fill} />;
      })}
    </svg>
  );
}

/** Renders a generated demo website with its own art direction; no third-party branding is used. */
export function DemoSite({ spec, page, token, k }: { spec: DemoSpec; page: string; token: string; k: string | null }) {
  const current = spec.pages.find((p) => p.slug === page) ?? spec.pages[0];
  const style: DemoStyle = spec.style ?? pickStyle(spec.template === "industrial" ? "construction" : spec.template === "services" ? "b2b" : spec.template, parseInt(createHash("md5").update(spec.brand.name).digest("hex").slice(0, 8), 16));
  const { palette: pal, type, layout, radius } = style;
  const href = (slug: string) => `/d/${token}?p=${slug}${k ? `&k=${encodeURIComponent(k)}` : ""}`;
  const es = spec.language === "es";
  const last = spec.pages[spec.pages.length - 1];
  const onPrimary = onColor(pal.primary, pal.ink, "#FFFFFF");
  const onAccent = onColor(pal.accent, pal.ink, "#FFFFFF");
  const display: CSSProperties = { fontFamily: `'${type.display}', serif`, fontWeight: type.displayWeight, textTransform: type.upper ? "uppercase" : undefined, letterSpacing: type.upper ? "0.01em" : "-0.015em", lineHeight: 1.02 };
  const name = spec.brand.name;
  const nameSize = `clamp(2.6rem, ${Math.max(6, Math.min(15, 160 / Math.max(name.length, 6)))}vw, ${Math.max(4.5, Math.min(11, 95 / Math.max(name.length, 6)))}rem)`;
  const markColors = [pal.primary, pal.accent, pal.ink];
  const btn = (bg: string, fg: string): CSSProperties => ({ background: bg, color: fg, borderRadius: radius >= 28 ? 999 : radius, fontWeight: 700 });
  const phone = spec.contact.phone;
  const tel = phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : undefined;

  const Cta = ({ light = false }: { light?: boolean }) => (
    <div className="mt-8 flex flex-wrap gap-3">
      <Link href={href(last.slug)} className="px-6 py-3.5 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2" style={btn(light ? pal.accent : pal.primary, light ? onAccent : onPrimary)}>{last.title}</Link>
      {tel && <a href={tel} className="px-6 py-3.5 text-[15px] underline-offset-4 hover:underline" style={{ color: light ? onPrimary : pal.ink, fontWeight: 700 }}>{es ? "Llamar" : "Call"} {phone}</a>}
    </div>
  );

  const Hero = ({ s }: { s: Section }) => {
    if (layout === "poster")
      return (
        <section className="px-5 pb-10 pt-12 md:px-10 md:pt-20">
          <h1 style={{ ...display, fontSize: nameSize, color: pal.ink, overflowWrap: "anywhere" }} className="max-w-[18ch]">{name}</h1>
          <div className="mt-10 grid gap-8 border-t-[3px] pt-8 md:grid-cols-[1.3fr_1fr]" style={{ borderColor: pal.ink }}>
            <div>
              <p style={{ ...display, fontSize: "clamp(1.5rem, 3vw, 2.25rem)", lineHeight: 1.15, textTransform: "none" }}>{s.heading}</p>
              {s.body && <p className="mt-4 max-w-[60ch] text-[17px] leading-relaxed" style={{ color: pal.muted }}>{s.body}</p>}
              <Cta />
            </div>
            <dl className="grid content-start gap-4 text-[15px]">
              {spec.contact.address && <div><dt style={{ color: pal.muted }}>{es ? "Dónde estamos" : "Find us"}</dt><dd className="mt-0.5 font-semibold">{spec.contact.address}</dd></div>}
              {phone && <div><dt style={{ color: pal.muted }}>{es ? "Teléfono" : "Phone"}</dt><dd className="mt-0.5 text-2xl font-bold">{phone}</dd></div>}
            </dl>
          </div>
        </section>
      );
    if (layout === "split")
      return (
        <section className="grid md:min-h-[78vh] md:grid-cols-[1.25fr_1fr]">
          <div className="flex flex-col justify-center px-5 py-14 md:px-12">
            <h1 style={{ ...display, fontSize: "clamp(2.4rem, 5.2vw, 4.6rem)", color: pal.ink }} className="max-w-[15ch]">{s.heading}</h1>
            {s.body && <p className="mt-6 max-w-[55ch] text-[17px] leading-relaxed" style={{ color: pal.muted }}>{s.body}</p>}
            <Cta />
          </div>
          <div className="flex flex-col justify-between gap-10 px-5 py-12 md:px-12" style={{ background: pal.primary, color: onPrimary }}>
            <Mark cells={style.mark} colors={[pal.accent, pal.paper, onPrimary === "#FFFFFF" ? "#FFFFFF" : pal.ink]} size={220} className="h-auto w-28 md:w-56" />
            <div>
              <p style={{ ...display, fontSize: "clamp(1.8rem, 3vw, 2.6rem)" }}>{name}</p>
              {spec.contact.address && <p className="mt-3 max-w-[40ch] text-[15px] opacity-85">{spec.contact.address}</p>}
              {phone && <p className="mt-1 text-xl font-bold">{phone}</p>}
            </div>
          </div>
        </section>
      );
    if (layout === "column")
      return (
        <section className="mx-auto max-w-3xl px-5 pb-12 pt-16 text-center md:pt-24">
          <div className="flex justify-center"><Mark cells={style.mark} colors={markColors} size={96} label={name} /></div>
          <p className="mt-6 text-[15px] font-semibold" style={{ color: pal.primary }}>{name}</p>
          <h1 style={{ ...display, fontSize: "clamp(2.3rem, 5vw, 4rem)", color: pal.ink }} className="mx-auto mt-3 max-w-[18ch]">{s.heading}</h1>
          {s.body && <p className="mx-auto mt-6 max-w-[58ch] text-[17px] leading-relaxed" style={{ color: pal.muted }}>{s.body}</p>}
          <div className="flex justify-center"><Cta /></div>
        </section>
      );
    // frame: an oversized initial cut by the edge carries the identity.
    return (
      <section className="relative overflow-hidden px-5 pb-16 pt-14 md:px-12 md:pt-24">
        <span aria-hidden style={{ ...display, color: pal.accent, fontSize: "min(62vw, 34rem)", lineHeight: 0.8, right: "-0.08em", top: "-0.02em" }} className="pointer-events-none absolute select-none opacity-90">{name.replace(/^(the|el|la|los|las)\s+/i, "").charAt(0)}</span>
        <div className="relative max-w-[40rem]">
          <p className="text-[15px] font-semibold" style={{ color: pal.primary }}>{name}</p>
          <h1 style={{ ...display, fontSize: "clamp(2.4rem, 5.5vw, 4.8rem)", color: pal.ink }} className="mt-3">{s.heading}</h1>
          {s.body && <p className="mt-6 max-w-[52ch] text-[17px] leading-relaxed" style={{ color: pal.ink, opacity: 0.8 }}>{s.body}</p>}
          <Cta />
        </div>
      </section>
    );
  };

  const List = ({ s }: { s: Section }) => {
    const items = s.items ?? [];
    const note = s.kind === "cards" && spec.servicesNote ? <p className="mt-6 text-[13px]" style={{ color: pal.muted }}>{spec.servicesNote}</p> : null;
    const h2 = <h2 style={{ ...display, fontSize: "clamp(1.9rem, 3.6vw, 3rem)", color: pal.ink }}>{s.heading}</h2>;
    if (s.kind === "team")
      return (
        <section className="mx-auto max-w-6xl px-5 py-16 md:px-10">
          {h2}
          <ul className="mt-8 grid gap-x-10 gap-y-6 sm:grid-cols-2">
            {items.map((it, j) => (
              <li key={j} className="flex items-center gap-4">
                <span aria-hidden className="grid size-14 shrink-0 place-items-center text-lg" style={{ ...display, background: j % 2 ? pal.accent : pal.primary, color: j % 2 ? onAccent : onPrimary, borderRadius: radius >= 14 ? 999 : radius }}>{it.title.replace(/^(dr|dra|lic|abg)\.?\s+/i, "").split(/\s+/).slice(0, 2).map((w) => w[0]).join("")}</span>
                <div><p className="text-lg font-bold">{it.title}</p>{it.text && <p className="text-[15px]" style={{ color: pal.muted }}>{it.text}</p>}</div>
              </li>
            ))}
          </ul>
        </section>
      );
    if (layout === "poster")
      return (
        <section className="px-5 py-14 md:px-10">
          {h2}
          <div className="mt-8">
            {items.map((it, j) => (
              <div key={j} className="grid gap-2 border-t-2 py-6 md:grid-cols-[1fr_1.2fr] md:gap-10" style={{ borderColor: pal.ink }}>
                <h3 style={{ ...display, fontSize: "clamp(1.4rem, 2.6vw, 2.1rem)", lineHeight: 1.1 }}>{it.title}</h3>
                <p className="max-w-[55ch] text-[17px] leading-relaxed" style={{ color: pal.muted }}>{it.text}</p>
              </div>
            ))}
          </div>
          {note}
        </section>
      );
    if (layout === "split")
      return (
        <section className="mx-auto max-w-6xl px-5 py-16 md:px-12">
          {h2}
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {items.map((it, j) => (
              <article key={j} className={`p-7 ${j === 0 ? "md:row-span-2 md:p-9" : ""}`} style={{ background: j === 0 ? pal.primary : "#FFFFFF", color: j === 0 ? onPrimary : pal.ink, borderRadius: radius }}>
                <h3 style={{ ...display, fontSize: j === 0 ? "clamp(1.7rem, 3vw, 2.4rem)" : "1.35rem", lineHeight: 1.1 }}>{it.title}</h3>
                <p className="mt-3 max-w-[50ch] leading-relaxed" style={{ opacity: j === 0 ? 0.9 : 1, color: j === 0 ? undefined : pal.muted }}>{it.text}</p>
              </article>
            ))}
          </div>
          {note}
        </section>
      );
    if (layout === "column")
      return (
        <section className="mx-auto max-w-3xl px-5 py-14">
          <div className="text-center">{h2}</div>
          <dl className="mt-10 divide-y" style={{ borderColor: `${pal.ink}22` }}>
            {items.map((it, j) => (
              <div key={j} className="grid gap-1 py-5 sm:grid-cols-[14rem_1fr] sm:gap-8" style={{ borderColor: `${pal.ink}22` }}>
                <dt className="text-lg font-bold" style={{ color: pal.primary }}>{it.title}</dt>
                <dd className={`leading-relaxed ${type.serifBody ? "leading-[1.7]" : ""}`} style={{ color: pal.muted }}>{it.text}</dd>
              </div>
            ))}
          </dl>
          {note && <div className="text-center">{note}</div>}
        </section>
      );
    return (
      <section className="px-5 py-16 md:px-12">
        {h2}
        <div className="mt-10 space-y-5">
          {items.map((it, j) => (
            <article key={j} className={`max-w-xl border-l-[6px] py-2 pl-6 ${j % 2 ? "md:ml-auto" : "md:ml-[8%]"}`} style={{ borderColor: j % 2 ? pal.accent : pal.primary }}>
              <h3 style={{ ...display, fontSize: "clamp(1.4rem, 2.4vw, 1.9rem)", lineHeight: 1.1 }}>{it.title}</h3>
              <p className="mt-2 leading-relaxed" style={{ color: pal.muted }}>{it.text}</p>
            </article>
          ))}
        </div>
        {note}
      </section>
    );
  };

  const render = (s: Section, i: number): ReactNode => {
    if (s.kind === "hero") return <Hero key={i} s={s} />;
    if (["cards", "team", "steps", "hours"].includes(s.kind)) return <List key={i} s={s} />;
    if (s.kind === "cta")
      return (
        <section key={i} className="px-5 py-14 md:px-12" style={{ background: pal.primary, color: onPrimary }}>
          <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-6">
            <div>
              <h2 style={{ ...display, fontSize: "clamp(1.9rem, 3.6vw, 3rem)" }} className="max-w-[20ch]">{s.heading}</h2>
              {s.body && <p className="mt-3 max-w-[55ch] opacity-85">{s.body}</p>}
            </div>
            <Link href={href(last.slug)} className="px-7 py-4 text-[15px]" style={btn(pal.accent, onAccent)}>{last.title}</Link>
          </div>
        </section>
      );
    if (s.kind === "form")
      return (
        <section key={i} className="mx-auto max-w-2xl px-5 pt-16">
          <h2 style={{ ...display, fontSize: "clamp(1.9rem, 3.6vw, 3rem)", color: pal.ink }} className="mb-6">{s.heading}</h2>
          <DemoForm field={s.body ?? ""} primary={pal.primary} onPrimary={onPrimary} ink={pal.ink} radius={radius} es={es} />
        </section>
      );
    if (s.kind === "contact")
      return (
        <section key={i} className="mx-auto max-w-2xl px-5 py-12 text-[15px]">
          <dl className="grid gap-5 sm:grid-cols-3">
            <div><dt style={{ color: pal.muted }}>{es ? "Teléfono" : "Phone"}</dt><dd className="mt-0.5 font-bold">{phone ? <a href={tel} className="underline-offset-4 hover:underline">{phone}</a> : es ? "Por confirmar" : "To confirm"}</dd></div>
            <div><dt style={{ color: pal.muted }}>{es ? "Dirección" : "Address"}</dt><dd className="mt-0.5 font-bold">{spec.contact.address ?? spec.city ?? "—"}</dd></div>
            <div><dt style={{ color: pal.muted }}>{es ? "Cómo llegar" : "Directions"}</dt><dd className="mt-0.5 font-bold">{spec.contact.mapsUrl ? <a className="underline" href={spec.contact.mapsUrl} target="_blank" rel="noopener noreferrer">{es ? "Abrir mapa" : "Open map"}</a> : "—"}</dd></div>
          </dl>
        </section>
      );
    return null;
  };

  const frame = layout === "frame";
  return (
    <div style={{ background: pal.paper, color: pal.ink, fontFamily: `'${type.body}', ${type.serifBody ? "Georgia, serif" : "system-ui, sans-serif"}`, minHeight: "100dvh", colorScheme: "light", boxShadow: frame ? `inset 0 0 0 12px ${pal.primary}` : undefined }} className={frame ? "p-3" : undefined}>
      <link rel="stylesheet" href={googleFontsHref(type)} />
      <p className="px-4 py-2 text-center text-[12px]" style={{ color: pal.muted, borderBottom: `1px solid ${pal.ink}1a` }}>{spec.disclaimer}</p>
      <header className={`flex flex-wrap items-center justify-between gap-3 px-5 py-4 md:px-10 ${layout === "split" ? "" : ""}`}>
        <Link href={href("inicio")} className="flex items-center gap-2.5 font-bold" style={{ color: pal.ink }}>
          {layout !== "column" && <Mark cells={style.mark} colors={markColors} size={28} />}
          <span style={layout === "poster" ? undefined : { ...display, fontSize: "1.2rem", lineHeight: 1.1 }}>{name}</span>
        </Link>
        <nav className="flex flex-wrap gap-1 text-[15px]" aria-label={es ? "Secciones" : "Sections"}>
          {spec.pages.slice(1).map((p) => {
            const on = p.slug === current.slug;
            return (
              <Link key={p.slug} href={href(p.slug)} aria-current={on ? "page" : undefined} className="px-3 py-1.5 font-semibold underline-offset-[6px]" style={on ? { textDecoration: "underline", textDecorationThickness: 2, textDecorationColor: pal.accent } : undefined}>{p.title}</Link>
            );
          })}
        </nav>
      </header>
      <main>{current.sections.map(render)}</main>
      <footer className="mt-10 px-5 py-10 text-[13px] md:px-10" style={{ borderTop: `1px solid ${pal.ink}1a`, color: pal.muted }}>
        <p className="font-semibold" style={{ color: pal.ink }}>{name}{spec.city ? `, ${spec.city}` : ""}</p>
        {spec.images.length > 0 && <p className="mt-1">{spec.images.map((im, i) => <a key={i} href={im.sourceUrl} target="_blank" rel="noopener noreferrer" className="mr-2 underline">{im.credit}</a>)}</p>}
        <p className="mt-1 max-w-[80ch]">{spec.disclaimer}</p>
      </footer>
    </div>
  );
}
