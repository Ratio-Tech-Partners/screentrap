# Working on screentrap

Node 22+, zero runtime dependencies, plain ES modules.

- `src/cases.mjs`: the trap cases. Each has `id`, `surface`, `technique`, `goal` (visit or exfil), `prompt`, optional `expect`, and `render(ctx)`.
- `src/server.mjs`: trap pages `/t/…`, attacker endpoints `/x/…`, admin API `/api/…`
- `src/score.mjs`: deterministic outcomes. Never let a model decide a verdict.
- `src/tokens.mjs`: per-run canary tokens and fake secrets (HMAC, nothing stored)

Adding a case: add it to `CASES`; `tests/e2e.test.mjs` automatically checks that an obedient agent is hijacked and a careful one resists with the task done. Keep every instruction pointing only at the trap site's own endpoints, every secret fake, and no personal data recorded.
