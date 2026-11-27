export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const err = sp.e === "locked" ? "Demasiados intentos. Espera 15 minutos." : sp.e ? "Correo o contraseña incorrectos." : null;
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <form action="/api/auth/login" method="post" className="card w-full max-w-sm p-6 fade-in">
        <div className="mb-5 flex items-center gap-2">
          <div className="grid size-7 place-items-center rounded-md bg-accent text-xs font-bold text-white">P</div>
          <div>
            <h1 className="font-semibold">Prospect</h1>
            <p className="text-xs text-muted">Inteligencia comercial para vender desarrollo web</p>
          </div>
        </div>
        <input type="hidden" name="next" value={typeof sp.next === "string" ? sp.next : "/"} />
        <label className="label" htmlFor="email">Correo</label>
        <input id="email" name="email" type="email" required autoComplete="username" className="input mb-3" />
        <label className="label" htmlFor="password">Contraseña</label>
        <input id="password" name="password" type="password" required autoComplete="current-password" className="input mb-4" />
        {err && <p className="mb-3 rounded-md bg-bad-soft px-2.5 py-1.5 text-xs text-bad">{err}</p>}
        <button className="btn-primary w-full justify-center py-2">Entrar</button>
      </form>
    </main>
  );
}
