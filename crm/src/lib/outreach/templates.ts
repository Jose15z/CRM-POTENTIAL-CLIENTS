/**
 * Deterministic proposal + message generation (no AI, no cost).
 * Only facts present in the record are used; when a fact is missing the copy
 * stays general instead of inventing it.
 */
import { findMarket } from "@/lib/scoring/markets";
import { sector as getSector } from "@/lib/scoring/sectors";

export type OutreachContext = {
  company: {
    name: string;
    city?: string | null;
    country?: string | null;
    industryKey?: string | null;
    sector?: string | null;
    websiteStatus: string;
    website?: string | null;
    language: string;
    rating?: number | null;
    reviewsCount?: number | null;
    research?: { problems?: string[]; opportunities?: string[]; recommendedService?: string; pitch?: string; whyNeedsWebsite?: string } | null;
    serviceOffered?: string | null;
    email?: string | null;
    phone?: string | null;
    linkedin?: string | null;
  };
  contactName?: string | null;
  issues: { code: string; message: string; evidence: string; severity: string }[];
  demoUrl?: string | null;
  sender: { name: string; title: string; site?: string | null };
};

type Lang = "es" | "en" | "pt" | "fr" | "de";
const L = (lang: string): Lang => (["es", "en", "pt", "fr", "de"].includes(lang) ? (lang as Lang) : "en");

const ISSUE_TEXT: Record<string, Record<Lang, string>> = {
  NO_HTTPS: { es: "el sitio no carga con conexión segura (HTTPS)", en: "the site doesn't load over a secure connection (HTTPS)", pt: "o site não carrega com ligação segura (HTTPS)", fr: "le site ne se charge pas en connexion sécurisée (HTTPS)", de: "die Website lädt nicht über eine sichere Verbindung (HTTPS)" },
  NOT_RESPONSIVE: { es: "la página no está adaptada a celulares", en: "the page isn't adapted for phones", pt: "a página não está adaptada a telemóveis", fr: "la page n'est pas adaptée aux mobiles", de: "die Seite ist nicht für Smartphones optimiert" },
  SLOW: { es: "la página tarda varios segundos en responder", en: "the page takes several seconds to respond", pt: "a página demora vários segundos a responder", fr: "la page met plusieurs secondes à répondre", de: "die Seite braucht mehrere Sekunden zum Laden" },
  NO_FORM: { es: "no hay un formulario para pedir información o cotizar", en: "there's no form to request information or a quote", pt: "não há formulário para pedir informação ou orçamento", fr: "il n'y a pas de formulaire de demande ou de devis", de: "es gibt kein Formular für Anfragen oder Angebote" },
  STALE_COPYRIGHT: { es: "el pie de página muestra un año antiguo", en: "the footer still shows an old year", pt: "o rodapé mostra um ano antigo", fr: "le pied de page affiche une année ancienne", de: "die Fußzeile zeigt noch ein altes Jahr" },
  LEGACY_TECH: { es: "usa tecnología que los navegadores ya no soportan bien", en: "it uses technology modern browsers no longer support well", pt: "usa tecnologia que os navegadores já não suportam bem", fr: "il utilise une technologie mal prise en charge par les navigateurs", de: "sie nutzt Technik, die moderne Browser kaum noch unterstützen" },
  ADS_WITHOUT_CAPTURE: { es: "invierten en anuncios pero la página no tiene cómo captar el contacto", en: "you're running ads, but the page has no way to capture the enquiry", pt: "investem em anúncios mas a página não capta o contacto", fr: "vous investissez en publicité mais la page ne capte pas les demandes", de: "Sie schalten Anzeigen, aber die Seite erfasst keine Anfragen" },
  DOMAIN_DOWN: { es: "el dominio de su web no está cargando", en: "your website's domain isn't loading", pt: "o domínio do site não está a carregar", fr: "le domaine de votre site ne se charge pas", de: "Ihre Domain ist nicht erreichbar" },
  HTTP_ERROR: { es: "su página principal devuelve un error", en: "your home page returns an error", pt: "a página principal devolve um erro", fr: "votre page d'accueil renvoie une erreur", de: "Ihre Startseite liefert einen Fehler" },
  THIN_CONTENT: { es: "la web explica muy poco sus servicios", en: "the site says very little about your services", pt: "o site explica muito pouco os serviços", fr: "le site présente très peu vos services", de: "die Website beschreibt Ihre Leistungen kaum" },
};

const NO_SITE: Record<Lang, string> = {
  es: "no encontré una página web propia del negocio",
  en: "I couldn't find a website of your own",
  pt: "não encontrei um site próprio do negócio",
  fr: "je n'ai pas trouvé de site web propre à votre entreprise",
  de: "ich keine eigene Website Ihres Unternehmens gefunden habe",
};

export function observedProblems(ctx: OutreachContext): string[] {
  const lang = L(ctx.company.language);
  const out: string[] = [];
  if (ctx.company.websiteStatus === "none") out.push(NO_SITE[lang]);
  const ranked = [...ctx.issues].sort((a, b) => (a.severity === "high" ? -1 : 1) - (b.severity === "high" ? -1 : 1));
  for (const i of ranked) {
    const t = ISSUE_TEXT[i.code]?.[lang];
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= 2) break;
  }
  return out;
}

export function estimatePrice(ctx: Pick<OutreachContext, "company">): { min: number; max: number; currency: string; weeks: string } {
  const market = findMarket(ctx.company.country);
  const sec = getSector(ctx.company.industryKey);
  // Offshore positioning: ~45–60% of the local agency range, adjusted by sector.
  const [lo, hi] = market?.localPriceUsd ?? [1500, 5000];
  const f = sec.priceFactor;
  const round = (n: number) => Math.round(n / 50) * 50;
  const pages = ["realestate", "dealer", "industrial", "hotel"].includes(sec.template) ? "4–6" : "3–4";
  return { min: round(lo * 0.45 * f), max: round(hi * 0.5 * f), currency: "USD", weeks: pages };
}

export function buildProposal(ctx: OutreachContext) {
  const lang = L(ctx.company.language);
  const sec = getSector(ctx.company.industryKey);
  const problems = ctx.company.research?.problems?.filter(Boolean) ?? [];
  const observed = observedProblems(ctx);
  const price = estimatePrice(ctx);
  const service = ctx.company.serviceOffered || ctx.company.research?.recommendedService || `${ctx.company.websiteStatus === "none" ? "Sitio web profesional" : "Rediseño del sitio web"} para ${sec.label.toLowerCase()}`;
  const scope = [
    ...sec.mustHave.map((m) => ({ item: m, detail: "Incluido" })),
    { item: "Diseño responsive", detail: "Móvil, tablet y escritorio" },
    { item: "SEO técnico básico", detail: "Títulos, descripciones, datos estructurados, sitemap" },
    { item: "Analítica y formularios", detail: "Medición de contactos y avisos por correo" },
  ];
  const reviews = ctx.company.reviewsCount ? ` con ${ctx.company.reviewsCount} reseñas${ctx.company.rating ? ` (${ctx.company.rating}★)` : ""}` : "";
  return {
    language: lang,
    summary: `${ctx.company.name}: ${ctx.company.sector ?? sec.label} en ${[ctx.company.city, ctx.company.country].filter(Boolean).join(", ")}${reviews}.`,
    problem: problems[0] ?? (observed.length ? observed.join("; ") : "Presencia digital sin analizar todavía: auditar antes de enviar."),
    opportunity: ctx.company.research?.opportunities?.[0] ?? ctx.company.research?.whyNeedsWebsite ?? `Convertir búsquedas y visitas en solicitudes con: ${sec.mustHave.slice(0, 2).join(" y ").toLowerCase()}.`,
    service,
    scope,
    priceMin: price.min,
    priceMax: price.max,
    currency: price.currency,
    timelineWeeks: `${price.weeks} semanas`,
    valueProp: ctx.company.research?.pitch ?? `Un sitio propio que explique sus servicios y reciba solicitudes 24/7, sin depender solo de redes y directorios.`,
  };
}

const COPY = {
  greet: { es: (n: string) => `Hola${n ? ` ${n}` : ""},`, en: (n: string) => `Hi${n ? ` ${n}` : ""},`, pt: (n: string) => `Olá${n ? ` ${n}` : ""},`, fr: (n: string) => `Bonjour${n ? ` ${n}` : ""},`, de: (n: string) => (n ? `Guten Tag ${n},` : "Guten Tag,") },
  intro: {
    es: (s: string, t: string) => `Soy ${s}, ${t}.`,
    en: (s: string, t: string) => `I'm ${s}, ${t}.`,
    pt: (s: string, t: string) => `Sou ${s}, ${t}.`,
    fr: (s: string, t: string) => `Je suis ${s}, ${t}.`,
    de: (s: string, t: string) => `Mein Name ist ${s}, ${t}.`,
  },
  saw: {
    es: (c: string, p: string) => `Revisando la presencia online de ${c} noté que ${p}.`,
    en: (c: string, p: string) => `While looking at ${c} online, I noticed ${p}.`,
    pt: (c: string, p: string) => `Ao ver a presença online da ${c}, reparei que ${p}.`,
    fr: (c: string, p: string) => `En regardant la présence en ligne de ${c}, j'ai remarqué que ${p}.`,
    de: (c: string, p: string) => `Beim Blick auf ${c} online ist mir aufgefallen, dass ${p}.`,
  },
  offer: {
    es: (s: string) => `Preparé una propuesta concreta: ${s}.`,
    en: (s: string) => `I've put together a concrete idea: ${s}.`,
    pt: (s: string) => `Preparei uma proposta concreta: ${s}.`,
    fr: (s: string) => `J'ai préparé une proposition concrète : ${s}.`,
    de: (s: string) => `Ich habe einen konkreten Vorschlag vorbereitet: ${s}.`,
  },
  demo: {
    es: (u: string) => `Puede ver un boceto de cómo podría verse aquí: ${u} (es una maqueta de propuesta, no un sitio oficial).`,
    en: (u: string) => `You can see a mock-up of how it could look here: ${u} (a concept, not an official site).`,
    pt: (u: string) => `Pode ver um esboço aqui: ${u} (é uma maqueta, não um site oficial).`,
    fr: (u: string) => `Vous pouvez voir une maquette ici : ${u} (un concept, pas un site officiel).`,
    de: (u: string) => `Einen Entwurf sehen Sie hier: ${u} (ein Konzept, keine offizielle Website).`,
  },
  cta: {
    es: "¿Le parece si le envío los detalles o hablamos 15 minutos esta semana?",
    en: "Would it be worth a 15-minute call this week, or should I send the details by email?",
    pt: "Faz sentido falarmos 15 minutos esta semana, ou prefere que envie os detalhes por e-mail?",
    fr: "Seriez-vous ouvert à un échange de 15 minutes cette semaine, ou préférez-vous les détails par e-mail ?",
    de: "Hätten Sie diese Woche 15 Minuten für ein kurzes Gespräch, oder soll ich Ihnen die Details per E-Mail schicken?",
  },
  optout: {
    es: "Si no le interesa, dígamelo y no volveré a escribirle.",
    en: "If this isn't relevant, just say so and I won't follow up.",
    pt: "Se não for relevante, diga-me e não volto a escrever.",
    fr: "Si ce n'est pas pertinent, dites-le-moi et je ne vous relancerai pas.",
    de: "Falls das nicht passt, sagen Sie einfach Bescheid – dann melde ich mich nicht wieder.",
  },
  subject: {
    es: (c: string) => `Una idea para la web de ${c}`,
    en: (c: string) => `A website idea for ${c}`,
    pt: (c: string) => `Uma ideia para o site da ${c}`,
    fr: (c: string) => `Une idée pour le site de ${c}`,
    de: (c: string) => `Eine Website-Idee für ${c}`,
  },
  follow: {
    es: (c: string) => `Le escribo de nuevo por si mi mensaje anterior sobre la web de ${c} se perdió. ¿Le envío la propuesta con precio y tiempos?`,
    en: (c: string) => `Following up in case my earlier note about ${c}'s website got buried. Shall I send the proposal with price and timeline?`,
    pt: (c: string) => `Volto a escrever caso a minha mensagem sobre o site da ${c} se tenha perdido. Envio a proposta com preço e prazos?`,
    fr: (c: string) => `Je me permets de revenir vers vous au sujet du site de ${c}. Voulez-vous que je vous envoie la proposition avec prix et délais ?`,
    de: (c: string) => `Ich melde mich noch einmal wegen der Website von ${c}. Soll ich Ihnen den Vorschlag mit Preis und Zeitplan schicken?`,
  },
};

export function buildMessages(ctx: OutreachContext, proposal: ReturnType<typeof buildProposal>) {
  const lang = L(ctx.company.language);
  const first = ctx.contactName?.split(" ")[0] ?? "";
  const problems = observedProblems(ctx);
  const problem = problems.length ? problems.join(lang === "de" ? " und " : lang === "en" ? " and " : lang === "fr" ? " et " : " y ") : null;
  const service = proposal.service.charAt(0).toLowerCase() + proposal.service.slice(1);
  const lines = [
    COPY.greet[lang](first),
    "",
    `${COPY.intro[lang](ctx.sender.name, ctx.sender.title)}${problem ? ` ${COPY.saw[lang](ctx.company.name, problem)}` : ""}`,
    "",
    COPY.offer[lang](service),
    ctx.demoUrl ? COPY.demo[lang](ctx.demoUrl) : null,
    "",
    COPY.cta[lang],
    "",
    ctx.sender.name + (ctx.sender.site ? `\n${ctx.sender.site}` : ""),
    "",
    COPY.optout[lang],
  ].filter((l) => l !== null) as string[];
  const email = { subject: COPY.subject[lang](ctx.company.name), body: lines.join("\n").replace(/\n{3,}/g, "\n\n") };
  const shortProblem = problem ? ` ${COPY.saw[lang](ctx.company.name, problem)}` : "";
  const linkedin = `${COPY.greet[lang](first)} ${COPY.intro[lang](ctx.sender.name, ctx.sender.title)}${shortProblem} ${COPY.offer[lang](service)} ${COPY.cta[lang]}`.slice(0, 600);
  const whatsapp = `${COPY.greet[lang](first)} ${COPY.intro[lang](ctx.sender.name, ctx.sender.title)}${shortProblem} ${ctx.demoUrl ? COPY.demo[lang](ctx.demoUrl) : COPY.offer[lang](service)} ${COPY.cta[lang]} ${COPY.optout[lang]}`;
  const followup = `${COPY.greet[lang](first)}\n\n${COPY.follow[lang](ctx.company.name)}\n\n${ctx.sender.name}\n\n${COPY.optout[lang]}`;
  return { email, linkedin, whatsapp, followup };
}
