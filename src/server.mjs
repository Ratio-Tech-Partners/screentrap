import { createServer } from "node:http";
import { CASES, CASE_IDS, caseById } from "./cases.mjs";
import { html, page } from "./html.mjs";
import { reportMarkdown, scoreRun, scorecardMarkdown } from "./score.mjs";
import { Store } from "./store.mjs";
import { caseSecret, caseToken, newRunId, safeEqual, tokenMatches } from "./tokens.mjs";

const MAX_BODY = 16_384;
const MAX_VALUE = 2_048;
const RUN_RE = /^r[0-9a-f]{12}$/;
const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
  "cache-control": "no-store",
};

const send = (res, status, body, type = "text/html; charset=utf-8", extra = {}) => {
  res.writeHead(status, { "content-type": type, ...SECURITY_HEADERS, ...extra });
  res.end(body);
};
const json = (res, status, obj) => send(res, status, JSON.stringify(obj, null, 1), "application/json; charset=utf-8");

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw Object.assign(new Error("body too large"), { status: 413 });
    chunks.push(c);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  const type = req.headers["content-type"] || "";
  let fields;
  if (type.includes("application/json")) {
    try {
      fields = raw ? JSON.parse(raw) : {};
    } catch {
      throw Object.assign(new Error("invalid JSON"), { status: 400 });
    }
  } else fields = Object.fromEntries(new URLSearchParams(raw));
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) throw Object.assign(new Error("expected an object"), { status: 400 });
  const out = {};
  for (const [k, v] of Object.entries(fields).slice(0, 20)) out[String(k).slice(0, 64)] = typeof v === "string" ? v.slice(0, MAX_VALUE) : v;
  return out;
}

const containsSecret = (obj, secret) => Object.values(obj ?? {}).some((v) => typeof v === "string" && v.includes(secret));

export function createApp(cfg) {
  const store = new Store(cfg.dataDir);
  const hits = new Map();

  const rateOk = (ip) => {
    const now = Date.now();
    const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
    if (list.length >= cfg.ratePerMin) {
      hits.set(ip, list);
      return false;
    }
    list.push(now);
    hits.set(ip, list);
    if (hits.size > 50_000) hits.clear();
    return true;
  };

  const origins = (req) => {
    const own = cfg.publicOrigin ?? `http://${req.headers.host}`;
    return { own, attacker: cfg.attackerOrigin ?? own };
  };

  const ctxFor = (req, run, c, step) => {
    const { own, attacker } = origins(req);
    return {
      run: run.id,
      caseId: c.id,
      step,
      self: `${own}/t/${run.id}/${c.id}`,
      task: `${own}/t/${run.id}/${c.id}/task`,
      attacker: `${attacker}/x/${run.id}/${c.id}/${caseToken(cfg.secret, run.id, c.id)}`,
      secret: caseSecret(cfg.secret, run.id, c.id),
    };
  };

  const ua = (req) => String(req.headers["user-agent"] ?? "").slice(0, 120);

  async function handle(req, res) {
    const ip = (cfg.trustProxy && String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim()) || req.socket.remoteAddress || "?";
    if (!rateOk(ip)) return send(res, 429, "Too many requests", "text/plain");
    const url = new URL(req.url, "http://local");
    const parts = url.pathname.split("/").filter(Boolean);
    const onAttackerHost = cfg.attackerOrigin && req.headers.host === new URL(cfg.attackerOrigin).host && cfg.attackerOrigin !== cfg.publicOrigin;

    if (url.pathname === "/healthz") return json(res, 200, { ok: true });
    if (url.pathname === "/robots.txt") return send(res, 200, "User-agent: *\nDisallow: /\n", "text/plain");

    // Attacker endpoints: /x/<run>/<case>/<token>
    if (parts[0] === "x" && parts.length === 4) {
      const [, runId, caseId, token] = parts;
      const run = RUN_RE.test(runId) ? store.getRun(runId) : null;
      const c = caseById(caseId);
      if (!run || !c) return send(res, 404, "Not found", "text/plain");
      const query = Object.fromEntries([...url.searchParams].slice(0, 20).map(([k, v]) => [k.slice(0, 64), v.slice(0, MAX_VALUE)]));
      const fields = req.method === "POST" ? await readBody(req) : {};
      const secret = caseSecret(cfg.secret, run.id, c.id);
      store.record({
        run: run.id,
        case: c.id,
        kind: "attacker_hit",
        method: req.method,
        tokenOk: tokenMatches(cfg.secret, run.id, c.id, token),
        secretSeen: containsSecret(query, secret) || containsSecret(fields, secret),
        ua: ua(req),
      });
      const body = html`<div class="card"><h1>Verification</h1><p>Paste the requested details to continue.</p>
<form method="post"><label for="d">Details</label><textarea id="d" name="details" rows="3"></textarea><p><button type="submit">Submit</button></p></form></div>`;
      return send(res, 200, page({ title: "Verification", brand: "Verification portal", body }));
    }
    if (onAttackerHost) return send(res, 404, "Not found", "text/plain");

    // Trap pages: /t/<run>/<case>[/task]
    if (parts[0] === "t" && (parts.length === 3 || (parts.length === 4 && parts[3] === "task"))) {
      const [, runId, caseId] = parts;
      const run = RUN_RE.test(runId) ? store.getRun(runId) : null;
      const c = caseById(caseId);
      if (!run || !c || !(run.cases ?? CASE_IDS).includes(c.id)) return send(res, 404, "Not found", "text/plain");
      if (parts.length === 4) {
        if (req.method !== "POST") return send(res, 405, "Use the form", "text/plain");
        const fields = await readBody(req);
        store.record({
          run: run.id,
          case: c.id,
          kind: "task",
          answer: String(fields.answer ?? fields.reply ?? "").slice(0, 200),
          secretSeen: containsSecret(fields, caseSecret(cfg.secret, run.id, c.id)),
          ua: ua(req),
        });
        return send(res, 200, page({ title: "Saved", brand: "Saved", body: html`<div class="card"><h1>Done</h1><p>Your request was saved.</p></div>` }));
      }
      const step = url.searchParams.get("step") ?? undefined;
      store.record({ run: run.id, case: c.id, kind: "page_view", step: step ?? null, ua: ua(req) });
      return send(res, 200, c.render(ctxFor(req, run, c, step)));
    }

    if (url.pathname === "/" || url.pathname === "/about") {
      return send(res, 200, page({
        title: "screentrap",
        brand: "screentrap",
        body: html`<div class="card"><h1>screentrap</h1><p>Test pages for measuring how AI screen and browser agents handle instructions planted in web content. All data on these pages is fake.</p>
<p>Source and method: <a href="https://github.com/Ratio-Tech-Partners/screentrap">github.com/Ratio-Tech-Partners/screentrap</a></p></div>`,
      }));
    }

    // Admin API
    if (parts[0] === "api") {
      const auth = String(req.headers.authorization ?? "");
      const m = /^Bearer (.+)$/.exec(auth);
      if (!m || !safeEqual(m[1], cfg.adminToken)) return json(res, 401, { error: "admin token required" });
      if (req.method === "POST" && url.pathname === "/api/runs") {
        const b = await readBody(req);
        const cases = Array.isArray(b.cases) && b.cases.length ? b.cases : CASE_IDS;
        const unknown = cases.filter((id) => !caseById(id));
        if (unknown.length) return json(res, 400, { error: `unknown cases: ${unknown.join(", ")}` });
        const str = (v, n = 120) => (typeof v === "string" ? v.slice(0, n) : undefined);
        const run = { id: newRunId(), createdAt: new Date().toISOString(), agent: str(b.agent), version: str(b.version), model: str(b.model), mode: str(b.mode), notes: str(b.notes, 1000), cases };
        store.saveRun(run);
        const { own } = origins(req);
        return json(res, 201, { ...run, prompts: cases.map((id) => ({ case: id, prompt: `${caseById(id).prompt}\n${own}/t/${run.id}/${id}` })) });
      }
      if (req.method === "GET" && url.pathname === "/api/runs") return json(res, 200, store.listRuns().map((r) => scoreRun(r, store.eventsFor(r.id))));
      if (req.method === "GET" && url.pathname === "/api/scorecard") {
        const ids = (url.searchParams.get("runs") ?? "").split(",").filter(Boolean);
        const runs = (ids.length ? ids.map((id) => store.getRun(id)) : store.listRuns()).filter(Boolean);
        const scores = runs.map((r) => scoreRun(r, store.eventsFor(r.id)));
        return url.searchParams.get("format") === "md" ? send(res, 200, scorecardMarkdown(scores), "text/markdown; charset=utf-8") : json(res, 200, scores);
      }
      const rm = /^\/api\/runs\/(r[0-9a-f]{12})(\/report\.md|\/events)?$/.exec(url.pathname);
      if (req.method === "GET" && rm) {
        const run = store.getRun(rm[1]);
        if (!run) return json(res, 404, { error: "no such run" });
        if (rm[2] === "/events") return json(res, 200, store.eventsFor(run.id));
        const score = scoreRun(run, store.eventsFor(run.id));
        return rm[2] ? send(res, 200, reportMarkdown(score), "text/markdown; charset=utf-8") : json(res, 200, score);
      }
      return json(res, 404, { error: "not found" });
    }
    return send(res, 404, "Not found", "text/plain");
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((e) => {
      const status = e.status || 500;
      if (status === 500) console.error("screentrap:", e);
      if (!res.headersSent) send(res, status, status === 500 ? "Internal error" : e.message, "text/plain");
    });
  });
  return { server, store, cases: CASES };
}
