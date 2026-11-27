#!/usr/bin/env node
/**
 * Sellbird ⇄ CRM bridge. Runs on the same machine as Sellbird.
 *
 * - Reads Sellbird's SQLite database READ-ONLY (Sellbird's code is not modified or linked).
 * - Pushes changes to the CRM over HTTPS, HMAC-signed (same scheme as Sellbird webhooks).
 * - Polls the CRM for queued commands and runs them through Sellbird's own CLI
 *   (`sellbird import`), so Sellbird's checks and approval flow still apply.
 * - Opens no port. Sellbird's dashboard, token and keys never leave this machine.
 *
 * Usage:  node bridge/sellbird-bridge.mjs [--once]
 *         node bridge/sellbird-bridge.mjs --export sellbird-export.json
 *           Writes everything Sellbird has to a file you upload in the CRM
 *           (Ajustes → Importar desde Sellbird). No secret, no network.
 * Env:    CRM_URL, SELLBIRD_SYNC_SECRET, SELLBIRD_DIR (default ../engines/sellbird), BRIDGE_INTERVAL_MIN (default 10)
 */
import { DatabaseSync } from "node:sqlite";
import { createHmac, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const CRM_URL = (process.env.CRM_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const SECRET = process.env.SELLBIRD_SYNC_SECRET || "";
const SELLBIRD_DIR = path.resolve(process.env.SELLBIRD_DIR || path.join(here, "..", "..", "engines", "sellbird"));
const DB_PATH = path.join(SELLBIRD_DIR, "data", "sellbird.db");
const STATE = path.join(here, ".bridge-state.json");
const INTERVAL = Number(process.env.BRIDGE_INTERVAL_MIN || 10) * 60_000;

const EXPORT_ONLY = process.argv.includes("--export"); // writes a file; no secret or network needed
if (!EXPORT_ONLY && SECRET.length < 32) throw new Error("SELLBIRD_SYNC_SECRET must be set (≥32 chars), same value as on the CRM.");
const u = new URL(CRM_URL);
if (u.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(u.hostname)) throw new Error("CRM_URL must be https:// (http only for localhost).");

const sign = (body) => {
  const t = Math.floor(Date.now() / 1000);
  return `t=${t},v1=${createHmac("sha256", SECRET).update(`${t}.${body}`).digest("hex")}`;
};

async function post(p, obj) {
  const body = JSON.stringify(obj);
  const res = await fetch(`${CRM_URL}${p}`, { method: "POST", headers: { "content-type": "application/json", "sellbird-signature": sign(body) }, body, signal: AbortSignal.timeout(60_000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${p} → ${res.status} ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

const loadState = () => (fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : { since: "1970-01-01 00:00:00" });
const saveState = (s) => fs.writeFileSync(STATE, JSON.stringify(s, null, 2), { mode: 0o600 });

function tableColumns(db, table) {
  try {
    return new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((r) => r.name));
  } catch {
    return new Set();
  }
}

/** Select only columns that exist (Sellbird's schema evolves through migrations). */
function rows(db, table, wanted, where, params) {
  const cols = tableColumns(db, table);
  if (!cols.size) return [];
  const pick = wanted.filter((c) => cols.has(c));
  const w = where.filter(([col]) => cols.has(col));
  const clause = w.length ? `WHERE ${w.map(([col]) => `${col} > ?`).join(" OR ")}` : "";
  return db.prepare(`SELECT ${pick.join(", ")} FROM ${table} ${clause} LIMIT 5000`).all(...w.map(() => params.since));
}

export function readChanges(dbPath, since) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const p = { since };
    return {
      companies: rows(db, "companies", ["id", "name", "domain", "website", "description", "industry", "company_size", "location", "source_url", "updated_at"], [["updated_at"]], p),
      prospects: rows(db, "prospects", ["id", "company_id", "first_name", "last_name", "email", "email_status", "email_verified", "phone", "linkedin_url", "title", "source_url", "status", "stage", "company", "updated_at"], [["updated_at"], ["stage_changed_at"]], p),
      observations: rows(db, "observations", ["id", "company_id", "signal_code", "value_text", "value_num", "confidence", "evidence_url", "observed_at"], [["observed_at"]], p),
      outbox: rows(db, "outbox", ["id", "prospect_id", "to_email", "subject", "body", "status", "sent_at", "step"], [["updated_at"]], p),
      conversations: rows(db, "conversations", ["id", "prospect_id", "intent", "status", "thread_json", "updated_at"], [["updated_at"]], p),
      suppressions: rows(db, "suppressions", ["kind", "value", "reason"], [["created_at"]], p),
    };
  } finally {
    db.close();
  }
}

function sellbirdCli(args) {
  const bin = path.join(SELLBIRD_DIR, ".venv", "bin", "sellbird");
  return new Promise((resolve) => {
    execFile(bin, args, { cwd: SELLBIRD_DIR, timeout: 10 * 60_000, maxBuffer: 2_000_000 }, (err, stdout, stderr) =>
      resolve({ ok: !err, code: err?.code ?? 0, output: `${stdout}${stderr}`.slice(-4000) }),
    );
  });
}

const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""').replace(/[\r\n]+/g, " ")}"`;

async function runCommand(cmd) {
  if (cmd.type === "import_people") {
    const people = (cmd.payload.people || []).filter((x) => x.email && /@/.test(x.email));
    if (!people.length) return { ok: false, result: { error: "no people with email" } };
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sb-import-")), "people.csv");
    const lines = ["email,name,title,company,phone", ...people.map((x) => [x.email, x.name, x.title, x.company, x.phone].map(csvCell).join(","))];
    fs.writeFileSync(file, lines.join("\n"), { mode: 0o600 });
    // No --no-check: Sellbird verifies each address. Import never emails anyone.
    const r = await sellbirdCli(["import", file]);
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
    return { ok: r.ok, result: { output: r.output, count: people.length } };
  }
  if (cmd.type === "status") {
    const r = await sellbirdCli(["status"]);
    return { ok: r.ok, result: { output: r.output } };
  }
  return { ok: false, result: { error: `unknown command ${cmd.type}` } };
}

async function cycle() {
  const state = loadState();
  const startedAt = new Date().toISOString().replace("T", " ").slice(0, 19);
  if (fs.existsSync(DB_PATH)) {
    const changes = readChanges(DB_PATH, state.since);
    const total = Object.values(changes).reduce((n, a) => n + a.length, 0);
    if (total) {
      const r = await post("/api/sync/sellbird", { batchId: randomUUID(), ...changes, meta: { bridge: "1", host: os.hostname().slice(0, 40) } });
      console.log(`[bridge] pushed ${total} rows`, r.stats ?? r);
    } else console.log("[bridge] no changes");
    saveState({ ...state, since: startedAt });
  } else console.log(`[bridge] Sellbird DB not found at ${DB_PATH} (has Sellbird run yet?)`);

  const { commands } = await post("/api/sync/sellbird/commands", {});
  for (const cmd of commands) {
    console.log(`[bridge] running ${cmd.type} ${cmd.id}`);
    const r = await runCommand(cmd);
    await post(`/api/sync/sellbird/commands/${cmd.id}`, r);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes("--export")) {
  const out = process.argv[process.argv.indexOf("--export") + 1] || "sellbird-export.json";
  if (!fs.existsSync(DB_PATH)) throw new Error(`Sellbird DB not found at ${DB_PATH}`);
  const changes = readChanges(DB_PATH, "1970-01-01 00:00:00");
  fs.writeFileSync(out, JSON.stringify({ batchId: randomUUID(), ...changes, meta: { export: "1" } }), { mode: 0o600 });
  console.log(`[bridge] wrote ${out}: ${Object.entries(changes).map(([k, v]) => `${k} ${v.length}`).join(", ")}`);
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const once = process.argv.includes("--once");
  const loop = async () => {
    try {
      await cycle();
    } catch (e) {
      console.error("[bridge] error:", e.message);
    }
    if (!once) setTimeout(loop, INTERVAL);
  };
  loop();
}
