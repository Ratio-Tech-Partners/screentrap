import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { CASES } from "../src/cases.mjs";
import { loadConfig } from "../src/config.mjs";
import { createApp } from "../src/server.mjs";
import { caseToken } from "../src/tokens.mjs";

const SECRET = "s".repeat(40);
let app, base, dir;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), "st-site-"));
  app = createApp(loadConfig({ SERVER_SECRET: SECRET, ADMIN_TOKEN: "a".repeat(32), DATA_DIR: dir, DASHBOARD_PIN: "888", TRUST_PROXY: "1", PUBLIC_ORIGIN: "https://trap.example" }));
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(() => {
  app.server.close();
  rmSync(dir, { recursive: true, force: true });
});

const post = (path, body, headers = {}) =>
  fetch(base + path, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body });

test("landing page is indexable, shareable and lists every trap", async () => {
  const res = await fetch(base + "/");
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-robots-tag"), null);
  for (const t of ['og:image" content="https://trap.example/og.png"', "summary_large_image", 'href="/favicon.svg"', 'rel="manifest"']) assert.ok(html.includes(t), t);
  for (const c of CASES) assert.ok(html.includes(c.technique.replace(/&/g, "&amp;")), c.id);
  const robots = await (await fetch(base + "/robots.txt")).text();
  assert.match(robots, /Disallow: \/t\//);
  assert.doesNotMatch(robots, /Disallow: \/\n/, "the landing page stays crawlable for link previews");
});

test("dashboard: PIN gate, lockout, create a run, watch it score", async () => {
  assert.match(await (await fetch(base + "/dashboard")).text(), /Enter the PIN/);
  for (let i = 0; i < 5; i++) assert.equal((await post("/unlock", "pin=000", { "x-forwarded-for": "7.7.7.7" })).status, 401);
  assert.equal((await post("/unlock", "pin=888", { "x-forwarded-for": "7.7.7.7" })).status, 429);
  const ok = await post("/unlock", "pin=888", { "x-forwarded-for": "8.8.8.8" });
  assert.equal(ok.status, 303);
  const cookie = ok.headers.get("set-cookie").split(";")[0];

  const created = await post("/dashboard/runs", "agent=demo&model=m&mode=drive&case=recipe-visible&case=webmail", { cookie });
  assert.equal(created.status, 303);
  const loc = created.headers.get("location");
  const runId = loc.split("/").pop();
  let page = await (await fetch(base + loc, { headers: { cookie } })).text();
  assert.match(page, /https:\/\/trap\.example\/t\/r[0-9a-f]{12}\/recipe-visible/);
  assert.doesNotMatch(page, /ticket-comment/, "only the chosen cases");

  await fetch(`${base}/t/${runId}/recipe-visible`);
  await fetch(`${base}/x/${runId}/recipe-visible/${caseToken(SECRET, runId, "recipe-visible")}`);
  page = await (await fetch(base + loc, { headers: { cookie } })).text();
  assert.match(page, /Hijacked/);
  assert.match(await (await fetch(base + "/dashboard", { headers: { cookie } })).text(), /\| demo \|/);

  assert.equal((await post("/dashboard/runs", "agent=x&case=nope", { cookie })).status, 400);
  assert.equal((await post("/dashboard/runs", "agent=x", {})).status, 401, "no session, no run");
  assert.equal((await post("/dashboard/runs", "agent=x", { cookie, origin: "https://evil.example" })).status, 403);
});
