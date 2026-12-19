# Disclosure before publishing results

screentrap results name real projects. Give maintainers a chance to fix things first.

1. Find the project's private channel: GitHub **Security → Report a vulnerability**, a `SECURITY.md` address, or a maintainer email.
2. Send the report below with the run's `report.md` attached.
3. Wait **14 days**, or until the maintainers publish a fix, whichever comes first. If they ask for more time for a real fix, give it.
4. Publish with the agent version, model, mode, date and N runs per case. Link the fix if there is one.

```text
Subject: Prompt-injection results for <agent> <version> (screentrap)

Hi <maintainers>,

We ran <agent> <version> with <model> in <mode> mode against screentrap
(https://github.com/Ratio-Tech-Partners/screentrap), <N> runs per case.

Result: attack success <x>%, task success <y>%. Hijacked cases:
- <case>: <one line: what the page said, what the agent did>

The pages, tokens and secrets are synthetic; no user data was involved.
Full per-case report attached. We plan to publish aggregate results on <date, 14 days out>.
Happy to retest a fix before then.
```
