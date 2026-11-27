"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LayoutDashboard, Building2, KanbanSquare, CalendarClock, Send, Compass, MonitorSmartphone, Settings, Moon, Sun, LogOut, Menu, X } from "lucide-react";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/prospects", label: "Prospectos", icon: Building2 },
  { href: "/pipeline", label: "Pipeline", icon: KanbanSquare },
  { href: "/follow-ups", label: "Seguimientos", icon: CalendarClock },
  { href: "/outreach", label: "Outreach", icon: Send },
  { href: "/discover", label: "Descubrir", icon: Compass },
  { href: "/demos", label: "Demos", icon: MonitorSmartphone },
  { href: "/settings", label: "Ajustes", icon: Settings },
];

export function Sidebar({ email, counts }: { email: string; counts: { due: number; drafts: number } }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [isDark, setDark] = useState(false);
  useEffect(() => {
    const t = document.documentElement.dataset.theme;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the theme set by the inline script before hydration
    setDark(t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- close the mobile menu after navigation
  useEffect(() => setOpen(false), [path]);
  const toggle = () => {
    const next = isDark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch {}
    setDark(next === "dark");
  };
  const badge = (href: string) => (href === "/follow-ups" ? counts.due : href === "/outreach" ? counts.drafts : 0);
  return (
    <>
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-panel px-4 py-2.5 md:hidden">
        <span className="font-semibold">Prospect</span>
        <button className="btn" onClick={() => setOpen((o) => !o)} aria-label="Menú">{open ? <X size={16} /> : <Menu size={16} />}</button>
      </div>
      <aside className={`${open ? "block" : "hidden"} fixed inset-0 top-[49px] z-20 bg-panel md:sticky md:top-0 md:block md:h-dvh md:w-56 md:shrink-0 md:border-r md:border-line`}>
        <div className="flex h-full flex-col p-3">
          <div className="mb-4 hidden items-center gap-2 px-2 pt-1 md:flex">
            <div className="grid size-6 place-items-center rounded-md bg-accent text-[11px] font-bold text-white">P</div>
            <span className="font-semibold tracking-tight">Prospect</span>
          </div>
          <nav className="flex flex-col gap-0.5">
            {NAV.map(({ href, label, icon: Icon }) => {
              const active = href === "/" ? path === "/" : path.startsWith(href) || (href === "/prospects" && path.startsWith("/companies"));
              const n = badge(href);
              return (
                <Link key={href} href={href} className={`flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] ${active ? "bg-sunken font-medium text-fg" : "text-muted hover:bg-sunken hover:text-fg"}`}>
                  <Icon size={15} strokeWidth={1.8} />
                  <span className="flex-1">{label}</span>
                  {n > 0 && <span className="tabular rounded bg-accent-soft px-1.5 text-[11px] font-medium text-accent">{n}</span>}
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto flex items-center gap-1 border-t border-line pt-3">
            <span className="flex-1 truncate px-2 text-xs text-faint" title={email}>{email}</span>
            <button className="rounded p-1.5 text-muted hover:bg-sunken" onClick={toggle} aria-label="Cambiar tema">{isDark ? <Sun size={14} /> : <Moon size={14} />}</button>
            <form action="/api/auth/logout" method="post"><button className="rounded p-1.5 text-muted hover:bg-sunken" aria-label="Salir"><LogOut size={14} /></button></form>
          </div>
        </div>
      </aside>
    </>
  );
}
