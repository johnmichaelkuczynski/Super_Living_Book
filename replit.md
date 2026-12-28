# Living Book

Paste or upload a text (up to 50,000 words; Claude prepares about 1,000 words at a time, or a selection of up to 2,000,) and discuss any paragraph with Claude, which adapts to how the reader thinks.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

_Populate as you build — short repo map plus pointers to the source-of-truth file for DB schema, API contracts, theme files, etc._

## Architecture decisions

- Claude is called with the user's own ANTHROPIC_API_KEY (their request), not a Replit AI integration.
- Text, conversations and profile live in the browser, even when signed in. The database holds the visitor count and signed-in users.

## Product

Clickable paragraphs, selection and whole-text dialogue, an on-request model of the text, a reader profile, and reader-fitted rewrites. The product spec is the user's uploaded "NEW LIVING BOOK" note.

## User preferences

- Use the Claude API key.
- Bright, cheery white and light blue; no gloomy styling.

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

## Standing book

- `/` takes the reader's own text; `/theoretical-knowledge` is the author's book, pre-loaded, with the same features. The reader profile is shared.
- Its text is `artifacts/living-book/src/books/theoretical-knowledge.json`, laid out by `scripts/src/build-standing-book.py`. Do not change the author's wording without being asked.

## Branding

- A Zhi Systems bar sits atop every page: logo linking to https://zhisystems.ai/, a public visitor count (once per browser, stored in the database) and Contact Us (contact@zhisystems.ai).

## Sign-in

- Google sign-in with the user's own OAuth credentials (their request, not Clerk or Replit Auth). Callback: `/api/auth/google/callback` on superlivingbook.com and www.
- Optional for now: no feature is gated. To gate a route later, add `requireUser` from `artifacts/api-server/src/lib/session.ts`.
