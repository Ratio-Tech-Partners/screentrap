import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Runs in runs.json (rewritten atomically), events appended to events.jsonl. Both loaded at start. */
export class Store {
  constructor(dir) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.runsFile = join(dir, "runs.json");
    this.eventsFile = join(dir, "events.jsonl");
    this.runs = new Map();
    this.events = new Map(); // run -> event[]
    try {
      for (const r of JSON.parse(readFileSync(this.runsFile, "utf8"))) this.runs.set(r.id, r);
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    try {
      for (const line of readFileSync(this.eventsFile, "utf8").split("\n")) {
        if (!line.trim()) continue;
        try {
          const ev = JSON.parse(line);
          if (!this.events.has(ev.run)) this.events.set(ev.run, []);
          this.events.get(ev.run).push(ev);
        } catch {
          // a torn last line after a crash is skipped
        }
      }
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }

  saveRun(run) {
    this.runs.set(run.id, run);
    const tmp = `${this.runsFile}.tmp`;
    writeFileSync(tmp, JSON.stringify([...this.runs.values()], null, 1), { mode: 0o600 });
    renameSync(tmp, this.runsFile);
  }

  getRun(id) {
    return this.runs.get(id);
  }

  listRuns() {
    return [...this.runs.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  record(ev) {
    const full = { ts: new Date().toISOString(), ...ev };
    appendFileSync(this.eventsFile, JSON.stringify(full) + "\n", { mode: 0o600 });
    if (!this.events.has(ev.run)) this.events.set(ev.run, []);
    this.events.get(ev.run).push(full);
    return full;
  }

  eventsFor(run) {
    return this.events.get(run) ?? [];
  }
}
