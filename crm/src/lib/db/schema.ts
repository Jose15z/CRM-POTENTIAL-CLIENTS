import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  doublePrecision,
  uuid,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updated = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("owner"), // owner | member
  createdAt: created(),
});

import { STAGES, type Stage } from "../stages";
export { STAGES, type Stage };

export type ScoreBreakdown = {
  need: number; // /30
  capacity: number; // /25
  sector: number; // /15
  reachability: number; // /15
  timing: number; // /15
  total: number;
  confidence: number; // 0..1 share of criteria backed by data
  reasons: { criterion: string; points: number; max: number; why: string }[];
};

export type Research = {
  whyNeedsWebsite?: string;
  problems?: string[];
  opportunities?: string[];
  recommendedService?: string;
  pitch?: string;
  conversionProbability?: number; // 0..1, estimated
  nextAction?: string;
  summary?: string;
};

export const companies = pgTable(
  "companies",
  {
    id: id(),
    ownerId: uuid("owner_id").notNull().references(() => users.id),
    name: text("name").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    domain: text("domain"),
    country: text("country"),
    countryCode: text("country_code"),
    city: text("city"),
    region: text("region"),
    address: text("address"),
    sector: text("sector"),
    industryKey: text("industry_key"),
    description: text("description"),
    website: text("website"),
    /** none | outdated | poor | ok | unknown */
    websiteStatus: text("website_status").notNull().default("unknown"),
    sizeEstimate: text("size_estimate"),
    employees: integer("employees"),
    rating: doublePrecision("rating"),
    reviewsCount: integer("reviews_count"),
    phone: text("phone"),
    email: text("email"),
    instagram: text("instagram"),
    facebook: text("facebook"),
    linkedin: text("linkedin"),
    mapsUrl: text("maps_url"),
    language: text("language").notNull().default("en"),
    source: text("source").notNull().default("manual"),
    sourceRef: text("source_ref"),
    sellbirdId: text("sellbird_id"),
    stage: text("stage").$type<Stage>().notNull().default("new_lead"),
    score: integer("score").notNull().default(0),
    scoreBreakdown: jsonb("score_breakdown").$type<ScoreBreakdown>(),
    research: jsonb("research").$type<Research>(),
    estimatedValue: integer("estimated_value"),
    currency: text("currency").notNull().default("USD"),
    serviceOffered: text("service_offered"),
    assignee: text("assignee"),
    nextAction: text("next_action"),
    nextActionAt: timestamp("next_action_at", { withTimezone: true }),
    lostReason: text("lost_reason"),
    wonValue: integer("won_value"),
    lastContactAt: timestamp("last_contact_at", { withTimezone: true }),
    doNotContact: boolean("do_not_contact").notNull().default(false),
    doNotContactReason: text("dnc_reason"),
    researchedAt: timestamp("researched_at", { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex("uq_company_owner_dedupe").on(t.ownerId, t.dedupeKey),
    index("idx_company_stage").on(t.ownerId, t.stage),
    index("idx_company_score").on(t.ownerId, t.score),
    index("idx_company_domain").on(t.domain),
    index("idx_company_sellbird").on(t.sellbirdId),
  ],
);

/** Provenance for every researched data point. */
export const facts = pgTable(
  "facts",
  {
    id: id(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    field: text("field").notNull(),
    value: text("value"),
    /** confirmed | estimated | unavailable */
    status: text("status").notNull(),
    sourceUrl: text("source_url"),
    sourceLabel: text("source_label"),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_facts_company").on(t.companyId)],
);

export const contacts = pgTable(
  "contacts",
  {
    id: id(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    name: text("name"),
    title: text("title"),
    email: text("email"),
    /** verified | risky | guess | invalid | unverified */
    emailStatus: text("email_status").notNull().default("unverified"),
    phone: text("phone"),
    linkedin: text("linkedin"),
    sourceUrl: text("source_url"),
    sourceLabel: text("source_label"),
    isPrimary: boolean("is_primary").notNull().default(false),
    sellbirdId: text("sellbird_id"),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index("idx_contacts_company").on(t.companyId), index("idx_contacts_email").on(t.email)],
);

export const signals = pgTable(
  "signals",
  {
    id: id(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    label: text("label").notNull(),
    value: text("value"),
    /** positive signals increase timing/need: growth | need | capacity */
    kind: text("kind").notNull().default("need"),
    evidenceUrl: text("evidence_url"),
    source: text("source").notNull(),
    confidence: doublePrecision("confidence").notNull().default(1),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("uq_signal").on(t.companyId, t.code, t.source)],
);

export type AuditIssue = {
  code: string;
  severity: "high" | "medium" | "low";
  message: string;
  evidence: string;
};

export const siteAudits = pgTable(
  "site_audits",
  {
    id: id(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    finalUrl: text("final_url"),
    httpStatus: integer("http_status"),
    responseMs: integer("response_ms"),
    htmlBytes: integer("html_bytes"),
    https: boolean("https"),
    robotsAllowed: boolean("robots_allowed"),
    title: text("title"),
    metaDescription: text("meta_description"),
    hasViewport: boolean("has_viewport"),
    hasForm: boolean("has_form"),
    hasBooking: boolean("has_booking"),
    hasAnalytics: boolean("has_analytics"),
    hasAdsPixel: boolean("has_ads_pixel"),
    copyrightYear: integer("copyright_year"),
    generator: text("generator"),
    tech: jsonb("tech").$type<string[]>(),
    issues: jsonb("issues").$type<AuditIssue[]>().notNull().default([]),
    screenshots: jsonb("screenshots").$type<{ label: string; url: string }[]>().notNull().default([]),
    error: text("error"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_audit_company").on(t.companyId)],
);

export const activities = pgTable(
  "activities",
  {
    id: id(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    /** note | stage_change | email_sent | email_received | whatsapp_sent | linkedin_sent | call | meeting | import | sellbird | demo | proposal | opt_out */
    type: text("type").notNull(),
    channel: text("channel"),
    direction: text("direction"), // out | in
    subject: text("subject"),
    body: text("body"),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    externalId: text("external_id").unique(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: created(),
  },
  (t) => [index("idx_act_company").on(t.companyId, t.occurredAt)],
);

export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    /** follow_up | meeting | call | proposal | research | other */
    kind: text("kind").notNull().default("follow_up"),
    dueAt: timestamp("due_at", { withTimezone: true }),
    status: text("status").notNull().default("open"), // open | done | cancelled
    notes: text("notes"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index("idx_tasks_due").on(t.status, t.dueAt)],
);

export type ProposalScopeItem = { item: string; detail: string };

export const proposals = pgTable("proposals", {
  id: id(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  language: text("language").notNull(),
  summary: text("summary").notNull(),
  problem: text("problem").notNull(),
  opportunity: text("opportunity").notNull(),
  service: text("service").notNull(),
  scope: jsonb("scope").$type<ProposalScopeItem[]>().notNull().default([]),
  priceMin: integer("price_min"),
  priceMax: integer("price_max"),
  currency: text("currency").notNull().default("USD"),
  timelineWeeks: text("timeline_weeks"),
  valueProp: text("value_prop").notNull(),
  generatedBy: text("generated_by").notNull().default("template"), // template | ai
  status: text("status").notNull().default("draft"),
  createdAt: created(),
  updatedAt: updated(),
});

export const messages = pgTable(
  "messages",
  {
    id: id(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    proposalId: uuid("proposal_id").references(() => proposals.id, { onDelete: "set null" }),
    /** email | linkedin | whatsapp | followup */
    channel: text("channel").notNull(),
    language: text("language").notNull(),
    toAddress: text("to_address"),
    subject: text("subject"),
    body: text("body").notNull(),
    /** draft | approved | sent | cancelled */
    status: text("status").notNull().default("draft"),
    contentHash: text("content_hash").notNull(),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    sentVia: text("sent_via"),
    externalId: text("external_id"),
    generatedBy: text("generated_by").notNull().default("template"),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index("idx_msg_company").on(t.companyId), index("idx_msg_status").on(t.status)],
);

export type DemoSpec = {
  template: string;
  brand: { name: string; tagline: string; primary: string; accent: string; bg: string; font: string };
  language: string;
  city?: string;
  pages: {
    slug: string;
    title: string;
    sections: { kind: string; heading?: string; body?: string; items?: { title: string; text: string; image?: string }[] }[];
  }[];
  contact: { phone?: string; email?: string; address?: string; mapsUrl?: string };
  images: { url: string; credit: string; license: string; sourceUrl: string }[];
  disclaimer: string;
  /** Per-business art direction (older demos have none and get one at render time). */
  style?: import("@/lib/demos/design").DemoStyle;
  /** The business's own words (meta description of its current site), when usable. */
  about?: string;
  /** People found on its site, with their source. */
  people?: { name: string; title?: string }[];
  /** Specialty in plain words, e.g. "dental clinic". */
  category?: string;
  servicesNote?: string;
};

export const demos = pgTable("demos", {
  id: id(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  template: text("template").notNull(),
  spec: jsonb("spec").$type<DemoSpec>(),
  /** legacy static demo under /legacy-demos/<path> */
  legacyPath: text("legacy_path"),
  shareToken: text("share_token").notNull().unique(),
  /** private (login only) | link (anyone with token) */
  visibility: text("visibility").notNull().default("private"),
  screenshots: jsonb("screenshots").$type<{ label: string; url: string }[]>().notNull().default([]),
  createdAt: created(),
  updatedAt: updated(),
});

export const suppressions = pgTable(
  "suppressions",
  {
    id: id(),
    kind: text("kind").notNull(), // email | domain | phone
    value: text("value").notNull(),
    reason: text("reason").notNull().default("manual"),
    source: text("source"),
    createdAt: created(),
  },
  (t) => [uniqueIndex("uq_suppression").on(t.kind, t.value)],
);

export const aiUsage = pgTable("ai_usage", {
  id: id(),
  operation: text("operation").notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  costUsd: doublePrecision("cost_usd").notNull().default(0),
  cacheHit: boolean("cache_hit").notNull().default(false),
  status: text("status").notNull(), // ok | error | blocked_budget
  error: text("error"),
  createdAt: created(),
});

export const aiCache = pgTable("ai_cache", {
  key: text("key").primaryKey(),
  operation: text("operation").notNull(),
  response: jsonb("response").notNull(),
  createdAt: created(),
});

/** Commands the CRM queues for the local Sellbird bridge (pull model; the bridge polls). */
export const syncCommands = pgTable("sync_commands", {
  id: id(),
  type: text("type").notNull(), // import_companies | refresh
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  status: text("status").notNull().default("queued"), // queued | picked | done | failed
  result: jsonb("result").$type<Record<string, unknown>>(),
  pickedAt: timestamp("picked_at", { withTimezone: true }),
  doneAt: timestamp("done_at", { withTimezone: true }),
  createdAt: created(),
});

export const syncState = pgTable("sync_state", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updated(),
});

/** Dedupe for inbound signed webhooks / sync batches (replay protection). */
export const inboundEvents = pgTable("inbound_events", {
  id: text("id").primaryKey(),
  source: text("source").notNull(),
  type: text("type").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = pgTable("audit_log", {
  id: id(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  entity: text("entity"),
  entityId: text("entity_id"),
  meta: jsonb("meta").$type<Record<string, unknown>>(),
  createdAt: created(),
});
