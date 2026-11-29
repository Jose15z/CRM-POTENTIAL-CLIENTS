import { createHash, createHmac, randomBytes } from "node:crypto";
import type { DemoSpec } from "@/lib/db/schema";
import { sector as getSector } from "@/lib/scoring/sectors";
import { categoryLabel, cleanAbout, pickStyle, servicesFor, taglineFor } from "./design";

type Company = {
  name: string; city?: string | null; country?: string | null; industryKey?: string | null; sector?: string | null;
  phone?: string | null; email?: string | null; address?: string | null; mapsUrl?: string | null; language: string;
  research?: { opportunities?: string[]; recommendedService?: string } | null;
};
/** Extra facts gathered for the demo: their current site's description and named people. */
export type DemoExtras = { about?: string | null; people?: { name: string; title?: string | null }[] };

type T = { es: string; en: string };
const t = (lang: string, v: T) => (lang === "es" ? v.es : v.en);

/** Sector blueprints. Items are clearly generic examples to be replaced with the client's real content. */
const BLUEPRINT: Record<string, { tagline: T; nav: { slug: string; title: T }[]; services: { title: T; text: T }[]; extra: { kind: string; heading: T; items: { title: T; text: T }[] }; formTitle: T; formField: T }> = {
  clinic: {
    tagline: { es: "Atención cercana, citas sin esperas", en: "Personal care, appointments without the wait" },
    nav: [{ slug: "servicios", title: { es: "Servicios", en: "Services" } }, { slug: "especialistas", title: { es: "Especialistas", en: "Specialists" } }, { slug: "citas", title: { es: "Pedir cita", en: "Book" } }],
    services: [
      { title: { es: "Consulta general", en: "General consultation" }, text: { es: "Valoración inicial y plan de tratamiento.", en: "Initial assessment and treatment plan." } },
      { title: { es: "Especialidades", en: "Specialties" }, text: { es: "Agrupe aquí las especialidades reales de la clínica.", en: "List the clinic's real specialties here." } },
      { title: { es: "Seguimiento", en: "Follow-up" }, text: { es: "Recordatorios y control posterior a la consulta.", en: "Reminders and post-visit follow-up." } },
    ],
    extra: { kind: "team", heading: { es: "Nuestro equipo", en: "Our team" }, items: [{ title: { es: "Perfil del especialista", en: "Specialist profile" }, text: { es: "Foto, formación y especialidad (contenido a confirmar con la clínica).", en: "Photo, training and specialty (to be confirmed with the clinic)." } }] },
    formTitle: { es: "Solicita tu cita", en: "Request an appointment" },
    formField: { es: "Motivo de la consulta y horario preferido", en: "Reason for visit and preferred time" },
  },
  law: {
    tagline: { es: "Asesoría legal clara desde la primera consulta", en: "Clear legal advice from the first consultation" },
    nav: [{ slug: "areas", title: { es: "Áreas de práctica", en: "Practice areas" } }, { slug: "equipo", title: { es: "Abogados", en: "Attorneys" } }, { slug: "consulta", title: { es: "Consulta", en: "Consultation" } }],
    services: [
      { title: { es: "Área de práctica 1", en: "Practice area 1" }, text: { es: "Describa el área con casos verificables del despacho.", en: "Describe the area with the firm's verifiable cases." } },
      { title: { es: "Área de práctica 2", en: "Practice area 2" }, text: { es: "Qué resuelven, para quién y cómo se inicia.", en: "What you solve, for whom, and how it starts." } },
      { title: { es: "Área de práctica 3", en: "Practice area 3" }, text: { es: "Preguntas frecuentes y plazos orientativos.", en: "FAQs and typical timelines." } },
    ],
    extra: { kind: "team", heading: { es: "Abogados", en: "Attorneys" }, items: [{ title: { es: "Perfil del abogado", en: "Attorney profile" }, text: { es: "Colegiatura, experiencia y áreas (a confirmar).", en: "Bar admission, experience and areas (to be confirmed)." } }] },
    formTitle: { es: "Cuéntenos su caso", en: "Tell us about your case" },
    formField: { es: "Resumen breve del asunto", en: "Brief summary of the matter" },
  },
  realestate: {
    tagline: { es: "Encuentra la propiedad indicada", en: "Find the right property" },
    nav: [{ slug: "propiedades", title: { es: "Propiedades", en: "Properties" } }, { slug: "vender", title: { es: "Vender", en: "Sell" } }, { slug: "contacto", title: { es: "Contacto", en: "Contact" } }],
    services: [
      { title: { es: "Apartamento · ejemplo", en: "Apartment · example" }, text: { es: "3 hab · 2 baños · ficha con galería y mapa.", en: "3 bed · 2 bath · listing with gallery and map." } },
      { title: { es: "Casa · ejemplo", en: "House · example" }, text: { es: "Filtros por zona, precio y tipo.", en: "Filter by area, price and type." } },
      { title: { es: "Local comercial · ejemplo", en: "Commercial · example" }, text: { es: "Formulario de interés por propiedad.", en: "Per-listing enquiry form." } },
    ],
    extra: { kind: "steps", heading: { es: "¿Quieres vender o arrendar?", en: "Selling or letting?" }, items: [{ title: { es: "Valoración", en: "Valuation" }, text: { es: "Solicita una valoración de tu inmueble.", en: "Request a valuation of your property." } }, { title: { es: "Publicación", en: "Listing" }, text: { es: "Fotos y ficha profesional.", en: "Professional photos and listing." } }] },
    formTitle: { es: "Me interesa una propiedad", en: "I'm interested in a property" },
    formField: { es: "Zona, presupuesto y tipo de inmueble", en: "Area, budget and property type" },
  },
  restaurant: {
    tagline: { es: "Cocina con historia, mesa reservada", en: "Food worth the trip, table reserved" },
    nav: [{ slug: "menu", title: { es: "Menú", en: "Menu" } }, { slug: "reservas", title: { es: "Reservas", en: "Reservations" } }, { slug: "ubicacion", title: { es: "Ubicación", en: "Find us" } }],
    services: [
      { title: { es: "Entradas", en: "Starters" }, text: { es: "Carta vigente a confirmar con el restaurante.", en: "Current menu to be confirmed with the restaurant." } },
      { title: { es: "Platos fuertes", en: "Mains" }, text: { es: "Fotos reales de los platos más pedidos.", en: "Real photos of the most-ordered dishes." } },
      { title: { es: "Eventos", en: "Events" }, text: { es: "Grupos y celebraciones con solicitud previa.", en: "Groups and celebrations by request." } },
    ],
    extra: { kind: "hours", heading: { es: "Horario", en: "Opening hours" }, items: [{ title: { es: "Horario publicado", en: "Published hours" }, text: { es: "Se sincroniza con la ficha de Google.", en: "Synced with the Google listing." } }] },
    formTitle: { es: "Reserva tu mesa", en: "Book a table" },
    formField: { es: "Fecha, hora y número de personas", en: "Date, time and party size" },
  },
  construction: {
    tagline: { es: "Obras con presupuesto cerrado y fecha de entrega.", en: "Fixed quotes and a finish date." },
    nav: [{ slug: "servicios", title: { es: "Servicios", en: "Services" } }, { slug: "como-trabajamos", title: { es: "Cómo trabajamos", en: "How we work" } }, { slug: "presupuesto", title: { es: "Pedir presupuesto", en: "Get a quote" } }],
    services: [
      { title: { es: "Obra nueva", en: "New construction" }, text: { es: "Viviendas y locales llave en mano.", en: "Homes and commercial spaces, turnkey." } },
      { title: { es: "Reformas", en: "Renovations" }, text: { es: "Presupuesto por partidas y calendario de obra.", en: "Itemised quotes and a build schedule." } },
      { title: { es: "Mantenimiento", en: "Maintenance" }, text: { es: "Contratos para comunidades y empresas.", en: "Contracts for buildings and businesses." } },
    ],
    extra: { kind: "steps", heading: { es: "Cómo trabajamos", en: "How we work" }, items: [
      { title: { es: "1. Visita", en: "1. Site visit" }, text: { es: "Vemos la obra y tomamos medidas.", en: "We see the site and take measurements." } },
      { title: { es: "2. Presupuesto", en: "2. Quote" }, text: { es: "Por partidas y con fecha de entrega.", en: "Itemised, with a finish date." } },
      { title: { es: "3. Obra", en: "3. Build" }, text: { es: "Un responsable te informa cada semana.", en: "One site lead updates you every week." } },
      { title: { es: "4. Entrega", en: "4. Handover" }, text: { es: "Revisión final y garantía por escrito.", en: "Final walkthrough and written warranty." } },
    ] },
    formTitle: { es: "Pide tu presupuesto", en: "Get your quote" },
    formField: { es: "Tipo de obra, dirección y plazo", en: "Type of job, address and timing" },
  },
  industrial: {
    tagline: { es: "Capacidad, calidad y cotizaciones rápidas", en: "Capacity, quality and fast quotes" },
    nav: [{ slug: "productos", title: { es: "Productos", en: "Products" } }, { slug: "sectores", title: { es: "Sectores", en: "Industries" } }, { slug: "cotizar", title: { es: "Cotizar", en: "Get a quote" } }],
    services: [
      { title: { es: "Línea de producto 1", en: "Product line 1" }, text: { es: "Ficha técnica descargable y referencias.", en: "Downloadable spec sheet and references." } },
      { title: { es: "Línea de producto 2", en: "Product line 2" }, text: { es: "Capacidades y tiempos de entrega.", en: "Capabilities and lead times." } },
      { title: { es: "Servicios", en: "Services" }, text: { es: "Instalación, mantenimiento o distribución.", en: "Installation, maintenance or distribution." } },
    ],
    extra: { kind: "steps", heading: { es: "Sectores atendidos", en: "Industries served" }, items: [{ title: { es: "Construcción", en: "Construction" }, text: { es: "Ejemplo: ajustar a los clientes reales.", en: "Example: adjust to real clients." } }, { title: { es: "Comercio", en: "Retail" }, text: { es: "Ejemplo.", en: "Example." } }] },
    formTitle: { es: "Solicita una cotización", en: "Request a quote" },
    formField: { es: "Referencia, cantidad y ciudad de entrega", en: "Item, quantity and delivery city" },
  },
  dealer: {
    tagline: { es: "Tu próximo vehículo, listo para ver", en: "Your next car, ready to view" },
    nav: [{ slug: "inventario", title: { es: "Inventario", en: "Inventory" } }, { slug: "financiacion", title: { es: "Financiación", en: "Financing" } }, { slug: "prueba", title: { es: "Prueba de manejo", en: "Test drive" } }],
    services: [
      { title: { es: "Sedán · ejemplo", en: "Sedan · example" }, text: { es: "Ficha con fotos, kilometraje y precio.", en: "Listing with photos, mileage and price." } },
      { title: { es: "SUV · ejemplo", en: "SUV · example" }, text: { es: "Filtros por marca, año y presupuesto.", en: "Filter by make, year and budget." } },
      { title: { es: "Pickup · ejemplo", en: "Pickup · example" }, text: { es: "Inventario editable por el concesionario.", en: "Inventory the dealer can update." } },
    ],
    extra: { kind: "steps", heading: { es: "Cómo comprar", en: "How it works" }, items: [{ title: { es: "Elige", en: "Browse" }, text: { es: "Revisa el inventario online.", en: "Browse the inventory online." } }, { title: { es: "Agenda", en: "Book" }, text: { es: "Pide una prueba de manejo.", en: "Request a test drive." } }] },
    formTitle: { es: "Agenda una prueba de manejo", en: "Book a test drive" },
    formField: { es: "Vehículo de interés y horario", en: "Vehicle of interest and preferred time" },
  },
  hotel: {
    tagline: { es: "Reserva directa, mejor estadía", en: "Book direct, stay better" },
    nav: [{ slug: "habitaciones", title: { es: "Habitaciones", en: "Rooms" } }, { slug: "experiencias", title: { es: "Experiencias", en: "Experiences" } }, { slug: "reservar", title: { es: "Reservar", en: "Book" } }],
    services: [
      { title: { es: "Habitación estándar", en: "Standard room" }, text: { es: "Fotos reales, capacidad y servicios.", en: "Real photos, capacity and amenities." } },
      { title: { es: "Suite", en: "Suite" }, text: { es: "Galería y solicitud de disponibilidad.", en: "Gallery and availability request." } },
      { title: { es: "Servicios", en: "Amenities" }, text: { es: "Desayuno, parqueadero, traslados (a confirmar).", en: "Breakfast, parking, transfers (to confirm)." } },
    ],
    extra: { kind: "steps", heading: { es: "Cerca de ti", en: "Nearby" }, items: [{ title: { es: "Guía local", en: "Local guide" }, text: { es: "Atracciones y cómo llegar.", en: "Attractions and directions." } }] },
    formTitle: { es: "Consulta disponibilidad", en: "Check availability" },
    formField: { es: "Fechas y número de huéspedes", en: "Dates and number of guests" },
  },
  services: {
    tagline: { es: "Servicios profesionales con resultados claros", en: "Professional services, clear results" },
    nav: [{ slug: "servicios", title: { es: "Servicios", en: "Services" } }, { slug: "nosotros", title: { es: "Nosotros", en: "About" } }, { slug: "contacto", title: { es: "Contacto", en: "Contact" } }],
    services: [
      { title: { es: "Servicio principal", en: "Core service" }, text: { es: "Qué incluye, para quién y precio orientativo.", en: "What's included, for whom and starting price." } },
      { title: { es: "Servicio complementario", en: "Add-on service" }, text: { es: "Detalle a confirmar con el negocio.", en: "Details to confirm with the business." } },
      { title: { es: "Agenda online", en: "Online booking" }, text: { es: "Solicitud de cita o llamada.", en: "Request a call or appointment." } },
    ],
    extra: { kind: "steps", heading: { es: "Cómo trabajamos", en: "How we work" }, items: [{ title: { es: "1 · Diagnóstico", en: "1 · Discovery" }, text: { es: "Entendemos la necesidad.", en: "We understand your need." } }, { title: { es: "2 · Propuesta", en: "2 · Proposal" }, text: { es: "Alcance y precio claros.", en: "Clear scope and price." } }] },
    formTitle: { es: "Hablemos", en: "Get in touch" },
    formField: { es: "¿En qué podemos ayudarte?", en: "How can we help?" },
  },
};

/** Drops SEO tails listings add to names ("B3 Engineering - Professional Consultant Services"). */
export const shortName = (name: string) => name.split(/\s+[-|–—:]\s+/)[0].trim() || name;

export function buildDemoSpec(c: Company, images: DemoSpec["images"] = [], extras: DemoExtras = {}): DemoSpec {
  const sec = getSector(c.industryKey);
  const bp = BLUEPRINT[c.industryKey ?? ""] ?? BLUEPRINT[sec.template] ?? BLUEPRINT.services;
  const lang = c.language === "es" ? "es" : "en";
  const seed = parseInt(createHash("md5").update(c.name).digest("hex").slice(0, 8), 16);
  const style = pickStyle(c.industryKey, seed);
  const where = [c.city, c.country].filter(Boolean).join(", ");
  const category = c.sector && !/^(other|otros)$/i.test(c.sector) ? c.sector.replace(/_/g, " ") : undefined;
  const specific = servicesFor(category, c.industryKey, lang);
  const items = (specific ?? bp.services.map((s) => ({ title: t(lang, s.title), text: t(lang, s.text) }))).map((s, i) => ({ ...s, image: images[i + 1]?.url }));
  const tagline = taglineFor(c.industryKey, seed, lang, t(lang, bp.tagline));
  const label = categoryLabel(category, lang);
  const about = cleanAbout(extras.about, c.name) ?? undefined;
  const people = (extras.people ?? []).filter((p) => p.name).slice(0, 4).map((p) => ({ name: p.name, title: p.title ?? undefined }));
  const team = people.length
    ? people.map((p) => ({ title: p.name, text: p.title ?? "" }))
    : bp.extra.items.map((x) => ({ title: t(lang, x.title), text: t(lang, x.text) }));
  const home = {
    slug: "inicio",
    title: t(lang, { es: "Inicio", en: "Home" }),
    sections: [
      { kind: "hero", heading: tagline, body: about ?? (label && (c.city || where) ? `${label} ${lang === "es" ? "en" : "in"} ${c.city ?? where}.` : where || undefined) },
      { kind: "cards", heading: t(lang, bp.nav[0].title), items },
      ...(people.length ? [{ kind: "team", heading: t(lang, bp.extra.heading), items: team }] : []),
      { kind: "cta", heading: t(lang, bp.formTitle), body: c.research?.opportunities?.[0] ?? undefined },
    ],
  };
  const pages: DemoSpec["pages"] = [
    home,
    { slug: bp.nav[0].slug, title: t(lang, bp.nav[0].title), sections: [{ kind: "cards", heading: t(lang, bp.nav[0].title), items }] },
    { slug: bp.nav[1].slug, title: t(lang, bp.nav[1].title), sections: [{ kind: people.length ? "team" : bp.extra.kind, heading: t(lang, bp.extra.heading), items: team }] },
    { slug: bp.nav[2].slug, title: t(lang, bp.nav[2].title), sections: [{ kind: "form", heading: t(lang, bp.formTitle), body: t(lang, bp.formField) }, { kind: "contact" }] },
  ];
  return {
    template: sec.template,
    brand: { name: shortName(c.name), tagline, primary: style.palette.primary, accent: style.palette.accent, bg: style.palette.paper, font: style.type.display },
    language: lang,
    city: where,
    pages,
    contact: { phone: c.phone ?? undefined, email: c.email ?? undefined, address: c.address ?? undefined, mapsUrl: c.mapsUrl ?? undefined },
    images,
    style,
    about,
    people,
    category: label ?? category,
    servicesNote: t(lang, { es: "Lista orientativa: se ajusta con los servicios reales del negocio.", en: "Indicative list: adjusted to the business's real services." }),
    disclaimer: t(lang, {
      es: `Concepto de propuesta preparado para ${c.name}. No es el sitio oficial del negocio; los textos de ejemplo se reemplazan por contenido real.`,
      en: `Concept proposal prepared for ${c.name}. Not the business's official website; example copy is replaced with real content.`,
    }),
  };
}

/** Optional: relevant, licence-clean photos from Unsplash (needs UNSPLASH_ACCESS_KEY; credit is stored and shown). */
export async function fetchStockImages(query: string, n = 4): Promise<DemoSpec["images"]> {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) return [];
  try {
    const res = await fetch(`https://api.unsplash.com/search/photos?per_page=${n}&orientation=landscape&query=${encodeURIComponent(query)}`, {
      headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { results: { urls: { regular: string }; user: { name: string; links: { html: string } }; links: { html: string } }[] };
    return json.results.map((r) => ({ url: r.urls.regular, credit: `Foto de ${r.user.name} en Unsplash`, license: "Unsplash License", sourceUrl: `${r.links.html}?utm_source=crm&utm_medium=referral` }));
  } catch {
    return [];
  }
}

export const newShareToken = () => randomBytes(18).toString("base64url");

/** Short-lived key that lets the screenshot worker open a private demo. */
export function previewKey(token: string, ttlSeconds = 600): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`${token}.${exp}`).digest("base64url");
  return `${exp}.${sig}`;
}

export function verifyPreviewKey(token: string, key?: string | null): boolean {
  if (!key || !process.env.AUTH_SECRET) return false;
  const [expStr, sig] = key.split(".");
  if (!expStr || !sig || Number(expStr) < Date.now() / 1000) return false;
  const expected = createHmac("sha256", process.env.AUTH_SECRET).update(`${token}.${expStr}`).digest("base64url");
  return expected.length === sig.length && createHash("sha256").update(expected).digest().equals(createHash("sha256").update(sig).digest());
}
