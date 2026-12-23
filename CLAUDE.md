# The Arena

Read-only dashboard for the pilot agent Knox (`/`), an operations room (`/tools.html`) and a separate portfolio board (`/board`). Plain HTML, CSS and JavaScript with no build step, plus Vercel functions in `api/`. How each feature works is in `README.md`.

## Before you change something

- What to build and what to refuse: `docs/PRODUCT.md`
- Anything a person sees: `docs/DESIGN.md`
- Anything in `api/`, `lib/`, `supabase/`, `vercel.json`, or that handles a key: `docs/THREAT_MODEL.md`
- A station's behavior: `.claude/skills/<station>/SKILL.md`

If a request conflicts with one of these, say so and ask. Do not quietly break the rule or rewrite it.

## Check your work

- `npm test` must pass. It needs no install and calls nothing real.
- A new or changed endpoint needs a test in `test/`, including the refused case (no key, wrong origin).
- For a visual change, open the page in a browser at desktop and phone width. `/#preview-code` plays a station without a key.
- When behavior changes, update `README.md` in the same change.

## Where things go

- Websites and repositories: `connections.js`. n8n workflows: `workflows.js`. Knox's tasks and schedule: `pilot.js`. Do not copy these lists elsewhere.
- Scripts that run on the Hermes machine: `hermes/`. Merging does not install them there.
- Database changes: a new numbered file in `supabase/migrations/`. Merging does not run it.

This repository is public, and Vercel may serve any file in it. Never commit keys, webhook addresses, personal data or board backups.
