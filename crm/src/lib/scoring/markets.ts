/**
 * Market reference data used for capacity scoring and pricing.
 * Tiers are an ESTIMATE of B2B purchasing power for small-business websites
 * (GDP per capita PPP bands, typical agency rates, SME digital spend). They are
 * labelled as estimates in the UI and should be revisited as you close deals.
 */
export type Market = {
  code: string;
  name: string;
  aliases: string[];
  tier: 1 | 2 | 3;
  language: string; // outreach language
  currency: string;
  /** typical local agency price for a 5-page business site, USD, estimated */
  localPriceUsd: [number, number];
  competition: "alta" | "media" | "baja";
  contactEase: "alta" | "media" | "baja";
  notes: string;
};

export const MARKETS: Market[] = [
  { code: "US", name: "Estados Unidos", aliases: ["usa", "united states", "eeuu", "ee.uu.", "estados unidos"], tier: 1, language: "en", currency: "USD", localPriceUsd: [3000, 12000], competition: "alta", contactEase: "media", notes: "Mayor volumen. CAN-SPAM: correo B2B en frío permitido con identificación y baja." },
  { code: "CA", name: "Canadá", aliases: ["canada", "canadá"], tier: 1, language: "en", currency: "CAD", localPriceUsd: [2500, 9000], competition: "media", contactEase: "media", notes: "CASL exige consentimiento implícito: dirección publicada visiblemente + relevancia al rol. Quebec en francés." },
  { code: "GB", name: "Reino Unido", aliases: ["uk", "united kingdom", "reino unido", "england", "inglaterra"], tier: 1, language: "en", currency: "GBP", localPriceUsd: [2500, 9000], competition: "alta", contactEase: "media", notes: "PECR: sociedades limitadas sí; sole traders requieren consentimiento." },
  { code: "AU", name: "Australia", aliases: ["australia"], tier: 1, language: "en", currency: "AUD", localPriceUsd: [3000, 10000], competition: "media", contactEase: "media", notes: "Spam Act: consentimiento inferido por dirección publicada y relevancia." },
  { code: "DE", name: "Alemania", aliases: ["germany", "alemania", "deutschland"], tier: 1, language: "de", currency: "EUR", localPriceUsd: [3000, 10000], competition: "media", contactEase: "baja", notes: "UWG §7: correo en frío B2B muy restringido. Priorizar llamada o LinkedIn." },
  { code: "FR", name: "Francia", aliases: ["france", "francia"], tier: 1, language: "fr", currency: "EUR", localPriceUsd: [2500, 8000], competition: "media", contactEase: "media", notes: "CNIL: B2B permitido si el mensaje se relaciona con la función del destinatario." },
  { code: "ES", name: "España", aliases: ["spain", "españa"], tier: 2, language: "es", currency: "EUR", localPriceUsd: [1200, 4500], competition: "alta", contactEase: "media", notes: "LSSI: comunicaciones comerciales por correo requieren consentimiento previo; usar teléfono/LinkedIn primero." },
  { code: "NL", name: "Países Bajos", aliases: ["netherlands", "países bajos", "holanda", "nederland"], tier: 1, language: "nl", currency: "EUR", localPriceUsd: [3000, 9000], competition: "media", contactEase: "media", notes: "Inglés aceptado en B2B. Telecommunicatiewet: opt-in salvo relación previa." },
  { code: "AE", name: "Emiratos Árabes Unidos", aliases: ["uae", "emiratos árabes unidos", "emiratos", "dubai", "dubái"], tier: 1, language: "en", currency: "AED", localPriceUsd: [2500, 10000], competition: "media", contactEase: "alta", notes: "WhatsApp Business es canal habitual. Gran demanda de hostelería y real estate." },
  { code: "CH", name: "Suiza", aliases: ["switzerland", "suiza", "schweiz"], tier: 1, language: "de", currency: "CHF", localPriceUsd: [5000, 15000], competition: "media", contactEase: "baja", notes: "Precio alto; exigen calidad y referencias. UCA art. 3: opt-in para correo masivo." },
  { code: "SG", name: "Singapur", aliases: ["singapore", "singapur"], tier: 1, language: "en", currency: "SGD", localPriceUsd: [3000, 10000], competition: "alta", contactEase: "media", notes: "PDPA y Spam Control Act: incluir remitente y opción de baja." },
  { code: "IE", name: "Irlanda", aliases: ["ireland", "irlanda"], tier: 1, language: "en", currency: "EUR", localPriceUsd: [2500, 8000], competition: "media", contactEase: "media", notes: "Similar a PECR para B2B corporativo." },
  { code: "NZ", name: "Nueva Zelanda", aliases: ["new zealand", "nueva zelanda"], tier: 1, language: "en", currency: "NZD", localPriceUsd: [2500, 8000], competition: "baja", contactEase: "media", notes: "Mercado pequeño con baja competencia offshore." },
  { code: "PT", name: "Portugal", aliases: ["portugal"], tier: 2, language: "pt", currency: "EUR", localPriceUsd: [1000, 4000], competition: "media", contactEase: "media", notes: "RGPD; B2B a correo corporativo genérico permitido con identificación y baja." },
  { code: "IT", name: "Italia", aliases: ["italy", "italia"], tier: 2, language: "en", currency: "EUR", localPriceUsd: [1500, 5000], competition: "media", contactEase: "media", notes: "Garante: opt-in para correo comercial; preferir contacto telefónico o LinkedIn." },
  { code: "BE", name: "Bélgica", aliases: ["belgium", "bélgica", "belgique"], tier: 1, language: "fr", currency: "EUR", localPriceUsd: [2500, 8000], competition: "media", contactEase: "media", notes: "Francés/neerlandés según región." },
  { code: "AT", name: "Austria", aliases: ["austria", "österreich"], tier: 1, language: "de", currency: "EUR", localPriceUsd: [3000, 9000], competition: "media", contactEase: "baja", notes: "Similar a Alemania: correo en frío restringido." },
  { code: "SE", name: "Suecia", aliases: ["sweden", "suecia"], tier: 1, language: "en", currency: "SEK", localPriceUsd: [3000, 9000], competition: "media", contactEase: "media", notes: "Inglés ampliamente aceptado en B2B." },
  { code: "DK", name: "Dinamarca", aliases: ["denmark", "dinamarca"], tier: 1, language: "en", currency: "DKK", localPriceUsd: [3000, 9000], competition: "media", contactEase: "media", notes: "Marketing Practices Act: opt-in para correo." },
  { code: "NO", name: "Noruega", aliases: ["norway", "noruega"], tier: 1, language: "en", currency: "NOK", localPriceUsd: [3500, 10000], competition: "baja", contactEase: "media", notes: "Alto poder adquisitivo; B2B a personas jurídicas permitido." },
  { code: "QA", name: "Catar", aliases: ["qatar", "catar"], tier: 1, language: "en", currency: "QAR", localPriceUsd: [2500, 9000], competition: "baja", contactEase: "alta", notes: "WhatsApp habitual; hostelería y servicios." },
  { code: "SA", name: "Arabia Saudita", aliases: ["saudi arabia", "arabia saudita", "arabia saudí"], tier: 1, language: "en", currency: "SAR", localPriceUsd: [2500, 9000], competition: "media", contactEase: "media", notes: "Mercado en expansión (Visión 2030)." },
  { code: "MX", name: "México", aliases: ["mexico", "méxico"], tier: 2, language: "es", currency: "MXN", localPriceUsd: [800, 3000], competition: "alta", contactEase: "alta", notes: "WhatsApp dominante. Ticket menor; mismo idioma." },
  { code: "CL", name: "Chile", aliases: ["chile"], tier: 2, language: "es", currency: "CLP", localPriceUsd: [900, 3500], competition: "media", contactEase: "alta", notes: "Poder adquisitivo alto en la región." },
  { code: "PA", name: "Panamá", aliases: ["panama", "panamá"], tier: 2, language: "es", currency: "USD", localPriceUsd: [900, 3500], competition: "baja", contactEase: "alta", notes: "Economía dolarizada; logística y servicios profesionales." },
  { code: "PR", name: "Puerto Rico", aliases: ["puerto rico"], tier: 2, language: "es", currency: "USD", localPriceUsd: [1500, 5000], competition: "baja", contactEase: "alta", notes: "Bilingüe, dólar, normas de EE. UU." },
  { code: "TH", name: "Tailandia", aliases: ["thailand", "tailandia"], tier: 3, language: "en", currency: "THB", localPriceUsd: [500, 2500], competition: "media", contactEase: "media", notes: "Hostelería y turismo; precios bajos." },
  { code: "CO", name: "Colombia", aliases: ["colombia"], tier: 3, language: "es", currency: "COP", localPriceUsd: [400, 1500], competition: "alta", contactEase: "alta", notes: "Mercado local del usuario. Ley 1581 (habeas data); WhatsApp dominante." },
];

const byAlias = new Map<string, Market>();
for (const m of MARKETS) {
  byAlias.set(m.code.toLowerCase(), m);
  byAlias.set(m.name.toLowerCase(), m);
  for (const a of m.aliases) byAlias.set(a, m);
}

export function findMarket(country?: string | null): Market | undefined {
  if (!country) return undefined;
  return byAlias.get(country.trim().toLowerCase());
}
