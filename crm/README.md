# Prospect — CRM e inteligencia comercial para vender desarrollo web

Plataforma para encontrar empresas en cualquier país que necesitan una web nueva o una renovación, investigarlas con evidencia, puntuarlas de 0 a 100 de forma explicable, generar demos y propuestas personalizadas, y gestionar todo el proceso de venta. Sellbird funciona como motor local de prospección y outreach.

## Qué hace

| Módulo | Ruta | Qué resuelve |
|---|---|---|
| Dashboard | `/` | Métricas reales (empresas, prioritarias, sin web, contactos, verificados, propuestas, enviados, respuestas, seguimientos, reuniones, ganados/perdidos, pipeline y cerrado en USD, conversión) y gráficos por país, industria, prioridad, evolución semanal, embudo y mercados. |
| Prospectos | `/prospects` | Tabla con búsqueda, filtros, orden, paginación, selección múltiple, mover de etapa, exportar CSV, eliminar con confirmación, posibles duplicados y "Enviar a Sellbird". |
| Company Intelligence | `/companies/[id]` | Scoring explicado, recomendación comercial, auditoría del sitio con evidencias y capturas, demos, propuesta, historial, decisores, tareas, señales, datos editables y fuentes (confirmado / estimado / no disponible). |
| Pipeline | `/pipeline` | Kanban de 11 etapas con arrastrar y soltar persistido; pide motivo al marcar Lost. |
| Seguimientos | `/follow-ups` | Vencidos, hoy, próximos, respuestas, reuniones, contactos pendientes, contactos sin siguiente paso y calendario mensual. |
| Outreach | `/outreach` | Propuesta + correo, LinkedIn, WhatsApp y seguimiento en el idioma del destinatario. Editar → aprobar → enviar (SMTP) o abrir en WhatsApp/correo y marcar enviado. Avisa si la empresa ya fue contactada y muestra la normativa del país. |
| Descubrir | `/discover` | Búsqueda gratuita en OpenStreetMap por ciudad y sector, con detección de duplicados e importación con análisis automático del sitio. Tabla de mercados por poder adquisitivo, idioma, competencia y facilidad de contacto. |
| Demos | `/demos`, `/d/[token]` | Demo multipágina por sector (clínica, bufete, inmobiliaria, restaurante, industrial, concesionario, hotel, servicios) con identidad propia, datos de contacto reales, aviso "no es el sitio oficial", enlace privado o compartible y capturas con Playwright. Incluye las 30 demos originales. |
| Ajustes | `/settings` | Estado de integraciones, sincronización con Sellbird, gasto y uso de IA, SMTP, almacenamiento. |

### Garantías
- **Nunca se envía nada sin tu clic.** Borrador → aprobado → enviado. `canSend` bloquea mensajes no aprobados, contenido ya enviado, el mismo canal en menos de 3 días, la lista de supresión y las empresas marcadas "no contactar".
- **No contactar es inmediato**: cancela borradores y tareas, y añade correos y teléfonos a la supresión. Un "unsubscribe" que llega desde Sellbird hace lo mismo.
- **No se inventan datos.** Cada dato tiene fuente y fecha, con estado confirmado / estimado / no disponible. Un criterio sin datos suma 0 al score.
- **Análisis web respetuoso**: respeta robots.txt, limita tamaño y tiempo, bloquea hosts privados (SSRF) y cada problema reportado lleva su evidencia.

## Scoring (0–100)

| Criterio | Peso | Fuente |
|---|---:|---|
| Necesidad web | 30 | Sin web verificada = 30; desactualizada/deficiente según problemas de la auditoría |
| Capacidad económica (estimada) | 25 | Nivel del mercado, reseñas, calificación, empleados |
| Potencial del sector | 15 | Tabla de sectores (`src/lib/scoring/sectors.ts`) |
| Facilidad de contacto | 15 | Decisor con nombre, correo verificado, teléfono, LinkedIn |
| Señales de crecimiento | 15 | Financiación, contratación, expansión, publicidad, reseñas recientes |

Prioridad: 85+ máxima · 70–84 muy interesante · 50–69 potencial · <50 baja. Cada ficha muestra el porqué de cada punto.

## Arranque local

```bash
cd crm
npm install
cp .env.example .env.local      # rellena AUTH_SECRET (≥32 caracteres) y ADMIN_EMAIL/ADMIN_PASSWORD
npm run user:create -- tu@correo.com "una-contraseña-larga"
npm run import:legacy           # importa ../negocios.csv, ../investigacion/** y el historial de envíos
npm run dev                     # http://localhost:3000
```

Sin `DATABASE_URL` se usa PGlite (Postgres embebido) en `.data/`. PGlite solo admite un proceso: detén `npm run dev` antes de ejecutar scripts como `import:legacy`, o usa un Postgres real.

Pruebas: `npm test` (unitarias + integración contra un Postgres temporal), `npm run typecheck`, `npx eslint src`.

## Sellbird

Sellbird (AGPL-3.0) está clonado sin modificaciones en `../engines/sellbird` con su propio entorno virtual. Configúralo siguiendo su `CLAUDE.md` (buzón de envío, verificador de correos, entrenamiento con tu web, señales).

```
┌──────────── Tu máquina ────────────┐            ┌──────── Vercel ────────┐
│ Sellbird (127.0.0.1, SQLite)       │            │ CRM Next.js            │
│   ▲ CLI: sellbird import           │  HTTPS     │  /api/sync/sellbird    │
│   │                                │  HMAC      │  /api/sync/.../commands│
│ bridge/sellbird-bridge.mjs ────────┼──────────▶ │  /api/webhooks/sellbird│
│   lee data/sellbird.db read-only   │  salida    │  Postgres (Supabase)   │
└────────────────────────────────────┘  solamente └────────────────────────┘
```

- El bridge solo abre conexiones **salientes**: el dashboard, el token y las claves de Sellbird nunca salen de tu máquina.
- **De Sellbird al CRM:** empresas, decisores con el estado de verificación del correo, señales de compra, correos enviados, respuestas y supresiones. La sincronización es idempotente.
- **Del CRM a Sellbird:** "Enviar a Sellbird" encola un comando. El bridge lo ejecuta con `sellbird import`, que verifica cada correo y no envía nada; aprobar y enviar sigue ocurriendo en Sellbird.
- **Webhooks** (opcional, en tiempo real): en `sellbird.local.yaml` añade `webhooks: [{ url: https://TU-CRM/api/webhooks/sellbird, secret_env: SELLBIRD_WEBHOOK_SECRET }]`.
- El CRM funciona igual sin Sellbird.

```bash
# En la máquina de Sellbird (crm/.env.local con SELLBIRD_SYNC_SECRET y CRM_URL)
CRM_URL=https://tu-crm.vercel.app npm run bridge   # bucle cada 10 min; --once para una pasada
```

**Licencia:** el CRM no incluye ni modifica código de Sellbird. Se comunica con él como un programa separado (lectura de su base de datos, su CLI y sus webhooks). Si modificas Sellbird y lo ofreces a terceros por red, la AGPL-3.0 te obliga a publicar el código fuente de esa versión modificada.

## Overture Maps (negocios adicionales a OSM, gratis)

[Overture Maps](https://overturemaps.org) publica cada mes datos abiertos de negocios (Meta, Microsoft, Foursquare, OSM y otros) con web, teléfono, redes y un índice de confianza. No necesita clave ni cuenta. La consulta corre en tu equipo con DuckDB (lee solo la zona pedida) y el archivo se sube en **Ajustes → Importar desde Overture Maps**:

```bash
npx tsx bridge/overture-export.ts --city Madrid --sectors clinic,law --min-confidence 0.7 --out madrid.json
```

Excluye negocios cerrados y cadenas. Al importar, una empresa que ya existe (misma web, mismo teléfono, o mismo nombre en la misma ciudad) solo recibe los campos que tenía vacíos; cada empresa guarda la fuente y la confianza como un dato con enlace. Atribución: © Overture Maps Foundation · © OpenStreetMap contributors (CDLA-Permissive-2.0 / ODbL).

## IA (opcional, con control de gasto)

`ANTHROPIC_API_KEY` + `AI_MONTHLY_BUDGET_USD` > 0 habilitan "Propuesta con IA" (modelo `claude-opus-5-5`, esfuerzo bajo, salida estructurada). Incluye caché por contenido, registro de tokens y coste en `/settings`, bloqueo al agotar el presupuesto, reintentos controlados por el SDK, y el texto de webs y correos se aísla como dato no confiable. Sin clave se usan plantillas deterministas sin coste. El análisis web, el scoring, la deduplicación y el descubrimiento no usan IA.

## Despliegue en Vercel

1. Crea una base de datos Postgres (Supabase → Connect → "Transaction pooler"). Pon la URL en `DATABASE_URL`.
2. Crea un Blob store en Vercel (para capturas): `BLOB_READ_WRITE_TOKEN`.
3. En Vercel, importa el repo con **Root Directory = `crm`**. Variables: `AUTH_SECRET`, `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (primer login), `SELLBIRD_SYNC_SECRET`, `PUBLIC_BASE_URL`, `SENDER_*`, y opcionalmente `SMTP_*`, `ANTHROPIC_API_KEY`, `AI_MONTHLY_BUDGET_USD` y `UNSPLASH_ACCESS_KEY`.
4. `vercel.json` ejecuta las migraciones (`npm run vercel-build`) antes de `next build`.
5. Inicia sesión con ADMIN_EMAIL/ADMIN_PASSWORD (crea al propietario) y después elimina `ADMIN_PASSWORD` de las variables.
6. Importa los datos existentes contra producción: `DATABASE_URL=... npm run import:legacy -- tu@correo.com`.
7. Las capturas con navegador no se ejecutan en Vercel. Usa el worker local apuntando a la misma base de datos: `DATABASE_URL=... BLOB_READ_WRITE_TOKEN=... npm run worker -- audit-all 20`.

## Lo que necesita credenciales tuyas

| Integración | Variable | Sin ella |
|---|---|---|
| Postgres de producción | `DATABASE_URL` | PGlite local |
| Envío de correo desde el CRM | `SMTP_*` | Copiar o abrir en tu correo y "Marcar enviado", o enviar por Sellbird |
| Verificación de correos y búsqueda de decisores | En Sellbird: `REOON_API_KEY` / `HUNTER_API_KEY` | Los correos quedan "sin verificar" |
| IA | `ANTHROPIC_API_KEY`, `AI_MONTHLY_BUDGET_USD` | Plantillas |
| Fotos para demos | `UNSPLASH_ACCESS_KEY` | Degradados de color de marca |
| Capturas en producción | `BLOB_READ_WRITE_TOKEN` | Disco local |

## Limitaciones conocidas
- Las demos generadas tienen textos en español o inglés (para pt/fr/de se usa inglés); el contenido de ejemplo está marcado como tal.
- Los tipos de cambio a USD del pipeline son aproximados (`src/lib/ui.ts`).
- OpenStreetMap tiene poca cobertura en negocios sin local. Sellbird ofrece DataForSEO (de pago, con estimación previa) cuando haga falta.
- Las notas normativas por país son orientativas y no constituyen asesoría legal.
