/**
 * Sector reference data: commercial potential (for scoring), demo template,
 * what a site in this sector must do, and OSM tags for free discovery.
 */
export type Sector = {
  key: string;
  label: string;
  potential: number; // 0..15
  template: "clinic" | "realestate" | "restaurant" | "law" | "industrial" | "dealer" | "hotel" | "services";
  mustHave: string[];
  /** price multiplier on base project price */
  priceFactor: number;
  osm: string[]; // Overpass tag filters, e.g. 'amenity=clinic'
  keywords: string[];
};

export const SECTORS: Sector[] = [
  { key: "clinic", label: "Clínicas y consultorios", potential: 15, template: "clinic", priceFactor: 1.3, mustHave: ["Solicitud de citas online", "Especialistas", "Servicios", "Ubicación"], osm: ["amenity=clinic", "amenity=doctors", "amenity=dentist", "healthcare=clinic"], keywords: ["clinic", "clínica", "medical", "médic", "dental", "dentist", "odontolog", "health", "salud", "physio", "fisioterapia", "dermat"] },
  { key: "law", label: "Bufetes de abogados", potential: 15, template: "law", priceFactor: 1.3, mustHave: ["Áreas de práctica", "Perfil de abogados", "Formulario de consulta"], osm: ["office=lawyer"], keywords: ["law", "abogad", "legal", "attorney", "lawyer", "bufete", "notar"] },
  { key: "realestate", label: "Inmobiliarias", potential: 14, template: "realestate", priceFactor: 1.4, mustHave: ["Catálogo de propiedades con filtros", "Fichas con galería", "Formulario por propiedad"], osm: ["office=estate_agent"], keywords: ["real estate", "inmobiliari", "realty", "properties", "propiedades", "realtor", "estate agent"] },
  { key: "construction", label: "Constructoras", potential: 13, template: "industrial", priceFactor: 1.3, mustHave: ["Portafolio de obras", "Capacidades", "Solicitud de cotización"], osm: ["craft=builder", "office=construction_company"], keywords: ["construc", "builder", "contractor", "obra", "remodel", "roofing", "techado"] },
  { key: "industrial", label: "Empresas industriales", potential: 13, template: "industrial", priceFactor: 1.4, mustHave: ["Catálogo de productos", "Sectores atendidos", "Solicitud de cotización"], osm: ["man_made=works", "industrial=factory"], keywords: ["industrial", "manufactur", "fábrica", "factory", "metal", "plástic", "machin"] },
  { key: "b2b", label: "Servicios B2B y consultoras", potential: 12, template: "services", priceFactor: 1.2, mustHave: ["Propuesta de valor", "Casos verificables", "Agenda de llamada"], osm: ["office=consulting", "office=company", "office=accountant"], keywords: ["consult", "agency", "agencia", "b2b", "accounting", "contab", "marketing", "software"] },
  { key: "hotel", label: "Hoteles", potential: 12, template: "hotel", priceFactor: 1.3, mustHave: ["Reserva directa", "Habitaciones", "Galería", "Ubicación"], osm: ["tourism=hotel", "tourism=guest_house"], keywords: ["hotel", "hostal", "guest house", "lodge", "resort", "inn"] },
  { key: "logistics", label: "Logística y distribución", potential: 11, template: "industrial", priceFactor: 1.2, mustHave: ["Servicios y cobertura", "Solicitud de cotización", "Rastreo o contacto operativo"], osm: ["office=logistics", "shop=wholesale"], keywords: ["logistic", "logístic", "freight", "transport", "distribu", "mayorista", "wholesale", "courier"] },
  { key: "dealer", label: "Concesionarios y autos usados", potential: 11, template: "dealer", priceFactor: 1.1, mustHave: ["Inventario con fichas", "Filtros", "Solicitud de prueba"], osm: ["shop=car"], keywords: ["auto sales", "car", "autos", "motors", "dealer", "vehícul", "usados"] },
  { key: "restaurant", label: "Restaurantes y grupos gastronómicos", potential: 9, template: "restaurant", priceFactor: 0.9, mustHave: ["Menú", "Reservas", "Galería", "Ubicación"], osm: ["amenity=restaurant"], keywords: ["restaurant", "restaurante", "trattoria", "bistro", "grill", "café", "cafe", "bar"] },
  { key: "beauty", label: "Estética y bienestar", potential: 8, template: "services", priceFactor: 0.9, mustHave: ["Servicios y precios", "Reserva de cita", "Galería"], osm: ["shop=beauty", "shop=hairdresser"], keywords: ["beauty", "belleza", "salon", "spa", "barber", "estética", "nails"] },
  { key: "retail", label: "Comercio y ferreterías", potential: 7, template: "industrial", priceFactor: 0.9, mustHave: ["Catálogo", "Cotización por lista", "Contacto"], osm: ["shop=hardware", "shop=furniture"], keywords: ["ferreter", "hardware", "store", "almacén", "tienda", "shop", "muebles", "furniture"] },
  { key: "other", label: "Otros servicios", potential: 6, template: "services", priceFactor: 1, mustHave: ["Servicios", "Contacto"], osm: [], keywords: [] },
];

export const SECTOR_BY_KEY = new Map(SECTORS.map((s) => [s.key, s]));

/** Classify free-text sector/description into a sector key (conventional code, no AI). */
export function classifySector(text?: string | null): string {
  if (!text) return "other";
  const t = text.toLowerCase();
  let best = "other";
  let bestHits = 0;
  for (const s of SECTORS) {
    const hits = s.keywords.filter((k) => t.includes(k)).length;
    if (hits > bestHits) {
      best = s.key;
      bestHits = hits;
    }
  }
  return best;
}

export function sector(key?: string | null): Sector {
  return SECTOR_BY_KEY.get(key ?? "other") ?? SECTOR_BY_KEY.get("other")!;
}
