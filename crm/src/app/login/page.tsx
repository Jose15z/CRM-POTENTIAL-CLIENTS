import { Sparkles, Radar, Gauge, MonitorSmartphone, ShieldCheck } from "lucide-react";

const FEATURES = [
  { icon: Radar, title: "Descubre empresas en cualquier país", text: "Negocios sin web o con sitios deficientes, con evidencias." },
  { icon: Gauge, title: "Scoring explicable de 0 a 100", text: "Necesidad, capacidad, sector, contacto y momento de compra." },
  { icon: MonitorSmartphone, title: "Demos personalizadas", text: "Muéstrale al cliente cómo se vería su nuevo sitio." },
  { icon: ShieldCheck, title: "Nada sale sin tu aprobación", text: "Outreach con control de duplicados y no contactar." },
];

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const err = sp.e === "locked" ? "Demasiados intentos. Espera 15 minutos." : sp.e ? "Correo o contraseña incorrectos." : null;
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="bg-grad-brand relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col">
        <div className="absolute inset-0 opacity-25 [background-image:radial-gradient(rgb(255_255_255/0.5)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="absolute -right-24 -bottom-24 size-96 rounded-full bg-white/10 blur-3xl" />
        <div className="relative flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25 backdrop-blur"><Sparkles size={17} /></span>
          <span className="text-lg font-semibold tracking-tight">Prospect</span>
        </div>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-[34px] leading-[1.1] font-semibold tracking-tight">Tu departamento de ventas para vender páginas web.</h2>
          <ul className="mt-8 space-y-4">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/12 ring-1 ring-white/20"><Icon size={16} /></span>
                <span><span className="block text-[14px] font-medium">{title}</span><span className="block text-[13px] text-white/75">{text}</span></span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className="bg-grad-soft flex items-center justify-center px-4 py-12">
        <form action="/api/auth/login" method="post" className="fade-in w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="bg-grad-brand grid size-9 place-items-center rounded-xl text-white shadow-md"><Sparkles size={17} /></span>
            <span className="text-lg font-semibold tracking-tight">Prospect</span>
          </div>
          <h1 className="text-[26px] font-semibold tracking-tight">Bienvenido de nuevo</h1>
          <p className="mt-1 mb-7 text-[13.5px] text-muted">Entra para ver tu pipeline y tus seguimientos de hoy.</p>
          <input type="hidden" name="next" value={typeof sp.next === "string" ? sp.next : "/"} />
          <label className="label" htmlFor="email">Correo</label>
          <input id="email" name="email" type="email" required autoComplete="username" className="input mb-4 py-2" placeholder="tu@correo.com" />
          <label className="label" htmlFor="password">Contraseña</label>
          <input id="password" name="password" type="password" required autoComplete="current-password" className="input mb-5 py-2" />
          {err && <p role="alert" className="mb-4 rounded-lg border border-bad/20 bg-bad-soft px-3 py-2 text-xs text-bad">{err}</p>}
          <button className="btn-primary w-full py-2.5 text-[14px]">Entrar</button>
          <p className="mt-6 text-center text-[11px] text-faint">Acceso privado · sesión cifrada</p>
        </form>
      </section>
    </main>
  );
}
