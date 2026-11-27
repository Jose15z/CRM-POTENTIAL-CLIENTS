"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { LayoutDashboard, Building2, KanbanSquare, CalendarClock, Send, Compass, MonitorSmartphone, Settings, Moon, Sun, LogOut, Menu, X, Search, CornerDownLeft, Sparkles } from "lucide-react";

const GROUPS = [
  { label: "Ventas", items: [
    { href: "/", label: "Dashboard", icon: LayoutDashboard },
    { href: "/prospects", label: "Prospectos", icon: Building2 },
    { href: "/pipeline", label: "Pipeline", icon: KanbanSquare },
    { href: "/follow-ups", label: "Seguimientos", icon: CalendarClock },
  ] },
  { label: "Crecimiento", items: [
    { href: "/outreach", label: "Outreach", icon: Send },
    { href: "/discover", label: "Descubrir", icon: Compass },
    { href: "/demos", label: "Demos", icon: MonitorSmartphone },
  ] },
  { label: "Sistema", items: [{ href: "/settings", label: "Ajustes", icon: Settings }] },
];
const ALL = GROUPS.flatMap((g) => g.items);

export function Sidebar({ name, email, counts }: { name: string; email: string; counts: { due: number; drafts: number } }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [isDark, setDark] = useState(false);
  useEffect(() => {
    const t = document.documentElement.dataset.theme;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the theme set by the inline script before hydration
    setDark(t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- close the mobile menu after navigation
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const toggle = () => {
    const next = isDark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch {}
    setDark(next === "dark");
  };
  const badge = (href: string) => (href === "/follow-ups" ? counts.due : href === "/outreach" ? counts.drafts : 0);

  return (
    <>
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-panel/85 px-4 py-2.5 backdrop-blur md:hidden">
        <Brand />
        <div className="flex gap-2">
          <button className="btn px-2" onClick={() => setPalette(true)} aria-label="Buscar"><Search size={15} /></button>
          <button className="btn px-2" onClick={() => setOpen((o) => !o)} aria-label="Menú">{open ? <X size={15} /> : <Menu size={15} />}</button>
        </div>
      </div>
      <aside className={`${open ? "block" : "hidden"} fixed inset-0 top-[53px] z-20 bg-panel md:sticky md:top-0 md:block md:h-dvh md:w-60 md:shrink-0 md:border-r md:border-line md:bg-panel-2`}>
        <div className="flex h-full flex-col p-3">
          <div className="mb-4 hidden px-2 pt-1.5 md:block"><Brand /></div>
          <button onClick={() => setPalette(true)} className="mb-4 flex items-center gap-2 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[13px] text-faint shadow-xs transition-colors hover:border-line-strong hover:text-muted">
            <Search size={14} />
            <span className="flex-1 text-left">Buscar…</span>
            <span className="kbd">⌘K</span>
          </button>
          <nav className="flex flex-col gap-4">
            {GROUPS.map((g) => (
              <div key={g.label}>
                <p className="mb-1 px-2 text-[10.5px] font-semibold tracking-[0.08em] text-faint uppercase">{g.label}</p>
                <div className="flex flex-col gap-0.5">
                  {g.items.map(({ href, label, icon: Icon }) => {
                    const active = href === "/" ? path === "/" : path.startsWith(href) || (href === "/prospects" && path.startsWith("/companies"));
                    const n = badge(href);
                    return (
                      <Link key={href} href={href} className={`group relative flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition-colors ${active ? "bg-panel font-medium text-fg shadow-sm ring-1 ring-line" : "text-muted hover:bg-sunken hover:text-fg"}`}>
                        {active && <span className="bg-grad-brand absolute top-1.5 bottom-1.5 -left-3 w-[3px] rounded-r-full" />}
                        <Icon size={15} strokeWidth={1.9} className={active ? "text-accent" : "text-faint group-hover:text-muted"} />
                        <span className="flex-1">{label}</span>
                        {n > 0 && <span className={`tabular rounded-md px-1.5 text-[11px] font-semibold ${href === "/follow-ups" ? "bg-warn-soft text-warn" : "bg-accent-soft text-accent"}`}>{n}</span>}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
          <div className="mt-auto space-y-2 pt-3">
            <div className="flex items-center gap-2.5 rounded-lg border border-line bg-panel p-2 shadow-xs">
              <span className="bg-grad-brand grid size-8 place-items-center rounded-lg text-xs font-semibold text-white uppercase">{name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-medium">{name}</p>
                <p className="truncate text-[11px] text-faint" title={email}>{email}</p>
              </div>
              <button className="rounded-md p-1.5 text-muted hover:bg-sunken hover:text-fg" onClick={toggle} aria-label="Cambiar tema">{isDark ? <Sun size={14} /> : <Moon size={14} />}</button>
              <form action="/api/auth/logout" method="post"><button className="rounded-md p-1.5 text-muted hover:bg-sunken hover:text-fg" aria-label="Salir"><LogOut size={14} /></button></form>
            </div>
          </div>
        </div>
      </aside>
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
    </>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <span className="bg-grad-brand grid size-7 place-items-center rounded-lg text-white shadow-md">
        <Sparkles size={14} strokeWidth={2.2} />
      </span>
      <span className="leading-tight">
        <span className="block text-[14px] font-semibold tracking-tight">Prospect</span>
        <span className="block text-[10.5px] text-faint">Sales intelligence</span>
      </span>
    </Link>
  );
}

function CommandPalette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const items = useMemo(() => {
    const nav = ALL.filter((n) => n.label.toLowerCase().includes(q.toLowerCase())).map((n) => ({ label: `Ir a ${n.label}`, href: n.href, icon: n.icon }));
    const search = q.trim() ? [{ label: `Buscar empresas: “${q.trim()}”`, href: `/prospects?q=${encodeURIComponent(q.trim())}`, icon: Search }] : [];
    return [...search, ...nav];
  }, [q]);
  const go = (href: string) => {
    onClose();
    router.push(href);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 px-4 pt-[14vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div role="dialog" aria-label="Buscar" className="scale-in w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-panel shadow-lg" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Search size={16} className="text-faint" />
          <input
            ref={input}
            value={q}
            onChange={(e) => { setQ(e.target.value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, items.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
              if (e.key === "Enter" && items[i]) go(items[i].href);
            }}
            placeholder="Busca una empresa o una sección…"
            className="h-12 flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint"
          />
          <span className="kbd">esc</span>
        </div>
        <ul className="max-h-80 overflow-y-auto p-2">
          {items.map((it, idx) => (
            <li key={it.href}>
              <button onMouseEnter={() => setI(idx)} onClick={() => go(it.href)} className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] ${idx === i ? "bg-sunken text-fg" : "text-muted"}`}>
                <it.icon size={15} className={idx === i ? "text-accent" : "text-faint"} />
                <span className="flex-1">{it.label}</span>
                {idx === i && <CornerDownLeft size={13} className="text-faint" />}
              </button>
            </li>
          ))}
          {items.length === 0 && <li className="px-3 py-6 text-center text-xs text-faint">Sin resultados</li>}
        </ul>
      </div>
    </div>
  );
}
