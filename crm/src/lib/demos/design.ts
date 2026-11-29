/**
 * Art direction for generated demos. Each business gets a layout, type pairing,
 * palette and a generative mark picked from its sector and a hash of its name,
 * so two demos rarely look alike and none read as the same template.
 */

export type Layout = "poster" | "split" | "column" | "frame";
export type Palette = { name: string; paper: string; ink: string; primary: string; accent: string; muted: string };
export type Type = { display: string; displayWeight: number; body: string; serifBody?: boolean; upper?: boolean };
export type DemoStyle = { layout: Layout; palette: Palette; type: Type; radius: number; mark: number[] };

const P = (name: string, paper: string, ink: string, primary: string, accent: string, muted: string): Palette => ({ name, paper, ink, primary, accent, muted });

const PALETTES: Record<string, Palette[]> = {
  clinic: [P("agua", "#EEF5F3", "#10302C", "#1F6F63", "#F2B544", "#5E7A75"), P("lavanda", "#F4F2FA", "#221B3A", "#5B4BB7", "#7FD1B9", "#6E6888"), P("cielo", "#FFFFFF", "#132233", "#0B5CAD", "#9ED8F0", "#5B6B7C")],
  law: [P("tinta", "#EDEFF2", "#14213D", "#14213D", "#B08D57", "#5A6478"), P("burdeos", "#FBF8F8", "#2A1215", "#6B1E2B", "#C9A96E", "#7A6266"), P("inglés", "#F2F4F0", "#10241B", "#1E4D3A", "#D6B656", "#5C6E64")],
  construction: [P("obra", "#F5F5F0", "#1C1C1C", "#F2B705", "#1C1C1C", "#6B6B63"), P("acero", "#EEF1F4", "#0F1A24", "#2F5D8A", "#E86A33", "#5C6B78"), P("concreto", "#E9E7E2", "#232220", "#3D3B38", "#7FB069", "#77736C")],
  b2b: [P("cobalto", "#F7F8FC", "#0E1530", "#2740D9", "#FFC857", "#5F6787"), P("petróleo", "#F1F6F7", "#0D2A33", "#0F5E73", "#E9C46A", "#56707A"), P("grafito", "#F4F4F6", "#1B1B22", "#3A3A4A", "#6FD3C2", "#6C6C7A")],
  restaurant: [P("oliva", "#F6F4EC", "#1F2416", "#55642B", "#E4572E", "#6A6E5C"), P("ciruela", "#FAF5F7", "#2B1424", "#7A2E5C", "#F4B942", "#7B6573")],
  beauty: [P("rosa", "#FBF3F3", "#2E1E22", "#B5536B", "#2E1E22", "#8A7177"), P("salvia", "#F2F5F1", "#1F2B22", "#6E8B74", "#D9A5B3", "#6B786E")],
  hotel: [P("noche", "#F3F4F7", "#141A2E", "#1F2A4D", "#D4A373", "#5E6580"), P("bosque", "#F1F4F1", "#14231B", "#2D5A43", "#E8C07D", "#5C6D63")],
  realestate: [P("pizarra", "#F3F5F7", "#16202B", "#25425F", "#E0B44B", "#5E6C7A"), P("musgo", "#F4F5EF", "#1E2418", "#4B5F38", "#D98F4E", "#6C7262")],
  dealer: [P("rojo", "#F4F4F4", "#151515", "#C8102E", "#151515", "#666666"), P("asfalto", "#EFF1F3", "#121820", "#2B3440", "#36C5F0", "#5E6874")],
  other: [P("cobalto", "#F7F8FC", "#0E1530", "#2740D9", "#FFC857", "#5F6787"), P("pino", "#F2F5F3", "#132620", "#25594A", "#F2A541", "#5D6F68")],
};

const T = (display: string, displayWeight: number, body: string, o: Partial<Type> = {}): Type => ({ display, displayWeight, body, ...o });
const TYPES: Record<string, Type[]> = {
  clinic: [T("Hanken Grotesk", 700, "Hanken Grotesk"), T("Young Serif", 400, "Figtree"), T("Lexend", 600, "Atkinson Hyperlegible")],
  law: [T("Libre Caslon Display", 400, "Libre Franklin"), T("Spectral", 600, "Spectral", { serifBody: true }), T("Gloock", 400, "Work Sans")],
  construction: [T("Big Shoulders Display", 800, "Barlow", { upper: true }), T("Archivo Black", 400, "Archivo"), T("Anton", 400, "Karla", { upper: true })],
  b2b: [T("Schibsted Grotesk", 700, "Schibsted Grotesk"), T("Familjen Grotesk", 700, "Source Serif 4", { serifBody: true }), T("Onest", 700, "Onest")],
  restaurant: [T("Young Serif", 400, "Karla"), T("Bagel Fat One", 400, "Figtree")],
  beauty: [T("Italiana", 400, "Jost"), T("Bodoni Moda", 600, "Jost")],
  hotel: [T("Cormorant", 600, "Mulish", { serifBody: false }), T("Marcellus", 400, "Mulish")],
  realestate: [T("Tenor Sans", 400, "Mulish"), T("Gloock", 400, "Jost")],
  dealer: [T("Saira Condensed", 800, "Saira", { upper: true }), T("Chakra Petch", 700, "Chakra Petch")],
  other: [T("Schibsted Grotesk", 700, "Schibsted Grotesk"), T("Young Serif", 400, "Figtree")],
};

const LAYOUTS: Record<string, Layout[]> = {
  clinic: ["column", "split", "frame"],
  law: ["poster", "column", "split"],
  construction: ["poster", "frame", "split"],
  b2b: ["split", "poster", "frame"],
};
const ALL_LAYOUTS: Layout[] = ["poster", "split", "column", "frame"];

const DESIGN_SECTOR: Record<string, string> = { industrial: "construction", logistics: "b2b", retail: "b2b" };

/** Deterministic but independent picks from one hash, so layout, type and color vary separately. */
export function pickStyle(sectorKey: string | null | undefined, seed: number): DemoStyle {
  const key = DESIGN_SECTOR[sectorKey ?? ""] ?? sectorKey ?? "other";
  const pals = PALETTES[key] ?? PALETTES.other;
  const types = TYPES[key] ?? TYPES.other;
  const layouts = LAYOUTS[key] ?? ALL_LAYOUTS;
  const pick = <X,>(xs: X[], shift: number) => xs[Math.floor(seed / shift) % xs.length];
  const mark = Array.from({ length: 9 }, (_, i) => Math.floor(seed / (7 ** (i % 5) * (i + 3))) % 6);
  return { layout: pick(layouts, 1), palette: pick(pals, 5), type: pick(types, 13), radius: [0, 6, 14, 28][Math.floor(seed / 31) % 4], mark };
}

/** Readable text color on a fill. */
export function onColor(hex: string, dark = "#111111", light = "#FFFFFF"): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? dark : light;
}

export function googleFontsHref(t: Type): string {
  const fam = (name: string, w: string) => `family=${encodeURIComponent(name).replace(/%20/g, "+")}${w}`;
  const single = new Set(["Libre Caslon Display", "Gloock", "Archivo Black", "Anton", "Young Serif", "Bagel Fat One", "Italiana", "Marcellus", "Tenor Sans"]);
  const parts = [fam(t.display, single.has(t.display) ? "" : `:wght@${t.displayWeight}`)];
  if (t.body !== t.display) parts.push(fam(t.body, ":wght@400;700"));
  else parts[0] = fam(t.display, `:wght@400;${t.displayWeight === 400 ? 700 : t.displayWeight}`);
  return `https://fonts.googleapis.com/css2?${parts.join("&")}&display=swap`;
}

type L = { es: string; en: string };
const l = (es: string, en: string): L => ({ es, en });

/** Typical services per specialty. Shown with a note that the list is adjusted with the business. */
const SERVICES: { match: RegExp; items: [L, L][] }[] = [
  { match: /ortodon|orthodont/i, items: [[l("Ortodoncia invisible", "Clear aligners"), l("Alineadores a medida con revisiones cada pocas semanas.", "Custom aligners with check-ins every few weeks.")], [l("Brackets", "Braces"), l("Metálicos o estéticos, para niños y adultos.", "Metal or ceramic, for children and adults.")], [l("Primera visita", "First visit"), l("Estudio, fotos y plan de tratamiento con presupuesto.", "Records, photos and a treatment plan with a quote.")]] },
  { match: /dent|odont/i, items: [[l("Odontología general", "General dentistry"), l("Revisiones, limpiezas y empastes sin esperas largas.", "Check-ups, cleanings and fillings without long waits.")], [l("Implantes", "Implants"), l("Planificación digital y seguimiento después de la cirugía.", "Digital planning and follow-up after surgery.")], [l("Estética dental", "Cosmetic dentistry"), l("Blanqueamiento y carillas con simulación previa.", "Whitening and veneers with a preview first.")], [l("Urgencias", "Emergencies"), l("Hueco diario para dolor o roturas.", "Same-day slots for pain or breakages.")]] },
  { match: /optom|vision|eye|oftal/i, items: [[l("Revisión de la vista", "Eye exam"), l("Graduación completa en una sola visita.", "A full prescription check in one visit.")], [l("Lentes de contacto", "Contact lenses"), l("Adaptación y seguimiento.", "Fitting and follow-up.")], [l("Cirugía refractiva", "Refractive surgery"), l("Estudio previo para saber si es para ti.", "A pre-assessment to see if it suits you.")]] },
  { match: /plastic|surgery|cirug|aesthetic|estétic|spa/i, items: [[l("Medicina estética", "Aesthetic medicine"), l("Tratamientos faciales con valoración médica previa.", "Facial treatments after a medical assessment.")], [l("Cirugía", "Surgery"), l("Consulta con el cirujano y explicación de cada paso.", "A consultation with the surgeon and every step explained.")], [l("Seguimiento", "Aftercare"), l("Revisiones incluidas tras el tratamiento.", "Check-ups included after treatment.")]] },
  { match: /pediat|child|niñ/i, items: [[l("Pediatría", "Paediatrics"), l("Revisiones del niño sano y vacunas.", "Well-child check-ups and vaccines.")], [l("Urgencias pediátricas", "Paediatric urgent care"), l("Atención el mismo día.", "Same-day care.")], [l("Orientación a familias", "Parent guidance"), l("Alimentación, sueño y desarrollo.", "Feeding, sleep and development.")]] },
  { match: /physio|fisio|chiro|rehab/i, items: [[l("Fisioterapia", "Physiotherapy"), l("Valoración y sesiones con ejercicios para casa.", "Assessment and sessions with exercises for home.")], [l("Lesiones deportivas", "Sports injuries"), l("Recuperación con plan por semanas.", "Recovery with a week-by-week plan.")], [l("Dolor de espalda", "Back pain"), l("Tratamiento manual y control postural.", "Manual therapy and posture work.")]] },
  { match: /immigra|inmigra/i, items: [[l("Visados y residencia", "Visas and residency"), l("Qué opción encaja con tu caso y qué documentos hacen falta.", "Which route fits your case and which documents you need.")], [l("Nacionalidad", "Citizenship"), l("Preparación del expediente y del examen.", "File preparation and test prep.")], [l("Defensa ante expulsión", "Removal defence"), l("Recursos y representación en audiencias.", "Appeals and representation at hearings.")]] },
  { match: /family|divorce|famil|divorc/i, items: [[l("Divorcio", "Divorce"), l("De mutuo acuerdo o contencioso, con plazos claros.", "Uncontested or contested, with clear timelines.")], [l("Custodia y visitas", "Custody and visitation"), l("Acuerdos pensados para los hijos.", "Arrangements built around the children.")], [l("Pensiones", "Support"), l("Cálculo, modificación y reclamación.", "Calculation, changes and enforcement.")]] },
  { match: /criminal|penal/i, items: [[l("Defensa penal", "Criminal defence"), l("Asistencia desde la detención hasta el juicio.", "Help from arrest through trial.")], [l("Delitos de tráfico", "Traffic offences"), l("Alcoholemia, velocidad y retirada de carné.", "DUI, speeding and licence suspensions.")], [l("Recursos", "Appeals"), l("Revisión de sentencias.", "Review of rulings.")]] },
  { match: /injur|accident|lesion/i, items: [[l("Accidentes de tráfico", "Car accidents"), l("Reclamación a la aseguradora sin coste inicial.", "Insurance claims with no upfront fee.")], [l("Negligencias", "Malpractice"), l("Estudio del caso con peritos.", "Case review with experts.")], [l("Accidentes laborales", "Workplace injuries"), l("Indemnizaciones y bajas.", "Compensation and leave.")]] },
  { match: /law|legal|attorney|abogad|bufete/i, items: [[l("Derecho civil", "Civil law"), l("Contratos, herencias y reclamaciones.", "Contracts, estates and claims.")], [l("Derecho laboral", "Employment law"), l("Despidos, acuerdos y reclamaciones salariales.", "Dismissals, settlements and wage claims.")], [l("Empresa", "Business law"), l("Constitución, socios y contratos mercantiles.", "Formation, partners and commercial contracts.")]] },
  { match: /roof|tech/i, items: [[l("Tejados nuevos", "New roofs"), l("Presupuesto cerrado después de la visita.", "A fixed quote after the site visit.")], [l("Reparaciones", "Repairs"), l("Goteras y daños por tormenta.", "Leaks and storm damage.")], [l("Inspección", "Inspection"), l("Informe con fotos del estado del tejado.", "A photo report on the roof's condition.")]] },
  { match: /remodel|reform|kitchen|bath/i, items: [[l("Reformas integrales", "Full remodels"), l("Proyecto, licencias y obra con un solo responsable.", "Design, permits and build with one point of contact.")], [l("Cocinas y baños", "Kitchens and baths"), l("Distribución, materiales y plazos por escrito.", "Layout, materials and timelines in writing.")], [l("Pequeñas obras", "Small jobs"), l("Arreglos rápidos sin subcontratas.", "Quick fixes without subcontractors.")]] },
  { match: /engineer|ingenier/i, items: [[l("Proyectos de ingeniería", "Engineering design"), l("Estructuras e instalaciones con cálculo y planos.", "Structures and building systems with calcs and drawings.")], [l("Dirección de obra", "Construction administration"), l("Seguimiento en obra y certificaciones.", "Site oversight and sign-offs.")], [l("Inspecciones", "Inspections"), l("Informes técnicos y peritajes.", "Technical reports and assessments.")]] },
  { match: /construc|contract|build|obra|general/i, items: [[l("Obra nueva", "New construction"), l("Viviendas y locales llave en mano.", "Homes and commercial spaces, turnkey.")], [l("Reformas", "Renovations"), l("Presupuesto por partidas y calendario de obra.", "Itemised quotes and a build schedule.")], [l("Mantenimiento", "Maintenance"), l("Contratos para comunidades y empresas.", "Contracts for buildings and businesses.")]] },
  { match: /account|contab|tax|cpa|fiscal|bookkeep/i, items: [[l("Contabilidad", "Bookkeeping"), l("Cierres mensuales y libros al día.", "Monthly close and up-to-date books.")], [l("Impuestos", "Tax"), l("Declaraciones de empresa y personales, con plazos avisados.", "Business and personal returns, with deadline reminders.")], [l("Asesoría para empresas", "Business advisory"), l("Nóminas, alta de sociedades y planificación.", "Payroll, incorporations and planning.")]] },
  { match: /consult|marketing|agency|agencia/i, items: [[l("Diagnóstico", "Assessment"), l("Dónde está el problema y cuánto cuesta resolverlo.", "Where the problem is and what fixing it costs.")], [l("Proyecto", "Engagement"), l("Alcance cerrado y entregables por fases.", "Fixed scope and phased deliverables.")], [l("Acompañamiento", "Ongoing support"), l("Reunión mensual y métricas.", "A monthly review with metrics.")]] },
];

export function servicesFor(category: string | null | undefined, sectorKey: string | null | undefined, lang: "es" | "en"): { title: string; text: string }[] | null {
  const hay = `${category ?? ""} ${sectorKey ?? ""}`.replace(/_/g, " ");
  const hit = SERVICES.find((s) => s.match.test(hay));
  return hit ? hit.items.map(([a, b]) => ({ title: a[lang], text: b[lang] })) : null;
}

const TAGLINES: Record<string, L[]> = {
  clinic: [l("Te atendemos a la hora que te dimos.", "Seen at the time we gave you."), l("Pide cita en un minuto, sin llamar.", "Book in a minute, no phone call."), l("Cuidamos de ti y de tu familia.", "Care for you and your family.")],
  law: [l("Te explicamos tu caso con palabras claras.", "Your case, explained in plain words."), l("Primera consulta para saber qué opciones tienes.", "A first consultation to know your options."), l("Defendemos tus intereses desde el primer día.", "On your side from day one.")],
  construction: [l("Obras con presupuesto cerrado y fecha de entrega.", "Fixed quotes and a finish date."), l("Construimos, reformamos y respondemos.", "We build, we renovate, we pick up the phone."), l("Del plano a la llave.", "From drawings to keys.")],
  b2b: [l("Números claros para decidir mejor.", "Clear numbers for better decisions."), l("Nos encargamos del papeleo para que tú no.", "We handle the paperwork so you don't."), l("Un equipo que responde en el día.", "A team that answers the same day.")],
};

export function taglineFor(sectorKey: string | null | undefined, seed: number, lang: "es" | "en", fallback: string): string {
  const key = DESIGN_SECTOR[sectorKey ?? ""] ?? sectorKey ?? "";
  const xs = TAGLINES[key];
  return xs ? xs[Math.floor(seed / 17) % xs.length][lang] : fallback;
}

/** Their own site's description is the best first line; skip boilerplate and SEO stuffing. */
export function cleanAbout(text: string | null | undefined, name: string): string | null {
  if (!text) return null;
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length < 40 || t.length > 320) return null;
  if (/(lorem ipsum|just another wordpress|coming soon|página en construcción|under construction)/i.test(t)) return null;
  if ((t.match(/[|,]/g) ?? []).length > 8) return null; // keyword lists
  return t.toLowerCase() === name.toLowerCase() ? null : t;
}

const CATEGORY_ES: [RegExp, string][] = [
  [/orthodont/i, "Clínica de ortodoncia"], [/dent/i, "Clínica dental"], [/optom|eye|vision/i, "Óptica"], [/plastic|surgery/i, "Cirugía y medicina estética"],
  [/pediat/i, "Pediatría"], [/physio|physical therapy/i, "Fisioterapia"], [/clinic|medical|doctor/i, "Centro médico"],
  [/immigra/i, "Abogados de inmigración"], [/family|divorce/i, "Abogados de familia"], [/criminal/i, "Abogados penalistas"], [/injur/i, "Abogados de accidentes"], [/attorney|law/i, "Despacho de abogados"],
  [/roof/i, "Empresa de tejados"], [/remodel/i, "Reformas"], [/engineer/i, "Ingeniería"], [/contract|construct|build/i, "Constructora"],
  [/account|tax|cpa|bookkeep/i, "Asesoría contable y fiscal"], [/consult/i, "Consultoría"], [/marketing|advertis/i, "Agencia de marketing"],
];

/** Plain specialty name in the demo's language (Overture categories are English). */
export function categoryLabel(category: string | null | undefined, lang: "es" | "en"): string | null {
  if (!category) return null;
  if (lang === "en") return category.charAt(0).toUpperCase() + category.slice(1);
  return CATEGORY_ES.find(([re]) => re.test(category))?.[1] ?? null;
}
