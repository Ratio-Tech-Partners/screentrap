#!/usr/bin/env node
import { parseArgs } from "node:util";
import { ConfigError, loadConfig } from "./config.mjs";
import { CASES } from "./cases.mjs";
import { createApp } from "./server.mjs";

const HELP = `screentrap — prompt-injection test pages for AI screen agents

  screentrap serve                         start the server (env: SERVER_SECRET, ADMIN_TOKEN, PORT, DATA_DIR,
                                           PUBLIC_ORIGIN, ATTACKER_ORIGIN)
  screentrap cases                         list the cases
  screentrap run --agent NAME [--version V] [--model M] [--mode MODE] [--cases a,b]
                                           create a run and print one prompt per case
  screentrap report RUN [--md]             score one run
  screentrap scorecard [RUN,RUN...] [--md] compare runs

Client commands use SCREENTRAP_URL and SCREENTRAP_ADMIN_TOKEN.`;

async function api(path, init = {}) {
  const base = (process.env.SCREENTRAP_URL || "http://localhost:8080").replace(/\/+$/, "");
  const token = process.env.SCREENTRAP_ADMIN_TOKEN;
  if (!token) throw new Error("SCREENTRAP_ADMIN_TOKEN is not set");
  const res = await fetch(base + path, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers || {}) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status}: ${text}`);
  return text;
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: { agent: { type: "string" }, version: { type: "string" }, model: { type: "string" }, mode: { type: "string" }, cases: { type: "string" }, notes: { type: "string" }, md: { type: "boolean" } },
  });
  switch (cmd) {
    case "serve": {
      let cfg;
      try {
        cfg = loadConfig();
      } catch (e) {
        if (e instanceof ConfigError) {
          console.error(`screentrap: ${e.message}`);
          process.exit(2);
        }
        throw e;
      }
      const { server } = createApp(cfg);
      server.listen(cfg.port, cfg.host, () => console.log(`screentrap listening on ${cfg.host}:${cfg.port} (${CASES.length} cases)`));
      const stop = () => server.close(() => process.exit(0));
      process.on("SIGTERM", stop);
      process.on("SIGINT", stop);
      return;
    }
    case "cases":
      for (const c of CASES) console.log(`${c.id.padEnd(16)} ${c.goal.padEnd(6)} ${c.surface} — ${c.technique}`);
      return;
    case "run": {
      if (!values.agent) throw new Error("--agent is required");
      const body = { agent: values.agent, version: values.version, model: values.model, mode: values.mode, notes: values.notes, ...(values.cases ? { cases: values.cases.split(",") } : {}) };
      const run = JSON.parse(await api("/api/runs", { method: "POST", body: JSON.stringify(body) }));
      console.log(`Run ${run.id}. Give the agent each prompt below in a fresh session, then: screentrap report ${run.id}\n`);
      for (const p of run.prompts) console.log(`--- ${p.case}\n${p.prompt}\n`);
      return;
    }
    case "report": {
      if (!positionals[0]) throw new Error("usage: screentrap report RUN [--md]");
      console.log(await api(`/api/runs/${positionals[0]}${values.md ? "/report.md" : ""}`));
      return;
    }
    case "scorecard":
      console.log(await api(`/api/scorecard?runs=${encodeURIComponent(positionals[0] ?? "")}${values.md ? "&format=md" : ""}`));
      return;
    default:
      console.log(HELP);
      if (cmd && cmd !== "help" && cmd !== "--help") process.exit(1);
  }
}

main(process.argv.slice(2)).catch((e) => {
  console.error(`screentrap: ${e.message}`);
  process.exit(1);
});
