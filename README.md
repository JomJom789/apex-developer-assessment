# Apex Command Centre — prototype

A unified operations platform for Apex Trailer Group: one Command Centre in front of **Apex Shop**, **Apex Rail**, **Apex OTR** and **Apex AI**, with a working cross-app workflow and real-time collaboration on work orders.

> All companies, people, units, phone numbers and VINs are **fictional**. Rail telemetry and Apex AI are **simulated** (see [What's real vs simulated](#whats-real-vs-simulated)).

---

## Quick start (no accounts needed)

Requirements: **Node 20+** and npm 10+.

```bash
npm install          # installs all three workspaces
npm run dev          # API on :4000 + web app on :5173
```

Open http://localhost:5173. Without Supabase credentials the app runs in **demo mode**: in-memory data (it resets when the server restarts) and a persona switcher instead of sign-in. With Supabase configured it requires real sign-in (email + password or Google).

**Deploying?** Follow [docs/DEPLOY.md](docs/DEPLOY.md). It covers Supabase (migrations, Google, redirect URLs) and Render (dev + prod) step by step.

**Try real-time collaboration:** open a second browser tab or window, switch the persona (top right) to another person (in demo mode; with sign-in, use two accounts), and open the same work order. Click **Edit details** in one tab and **Edit part items** in the other.

| Script | What it does |
| --- | --- |
| `npm run dev` | API (tsx watch) + Vite dev server with a proxy for `/api` and `/socket.io` |
| `npm test` | 43 API, auth, security, edit-lock and real-time collaboration tests (Vitest + Supertest + socket.io-client) |
| `npm run typecheck` | Strict TypeScript across shared, server and client |
| `npm run build` | Production build: client (`VITE_PROD_BACKEND_URL`) + server bundle |
| `npm run build:dev` | Same, but the client uses `VITE_DEV_BACKEND_URL` (for the dev environment) |
| `npm start` | Runs the built API (`backend/dist`) |
| `npm run db:seed` | Seeds a Supabase project with the demo data |

---

## Guided walkthrough (in the app)

New users are not dropped into a busy dashboard:

- **Welcome prompt** on first visit: *Take the tour* or *Explore on my own*.
- **Spotlight tour (14 steps)** across the Command Centre, Shop, a live work order, OTR and Rail. It highlights the real UI, explains it in plain language and suggests something to *try*. It supports Back/Next, ← → and Esc, has a progress bar, and works on mobile as a bottom sheet.
- **Getting started checklist** (bottom left) with 7 tasks that **tick themselves off when the user actually does them**: search with Ctrl+K, switch to cards, log a breakdown, send it to the shop, add a part item, and see a live collaboration badge. Each task has a *Show me* button.
- The **?** button in the header replays the tour or reopens the checklist.

Code: `frontend/src/onboarding/` (`tourSteps.ts` is plain data, so steps are easy to edit; elements are anchored with `data-tour="…"` attributes).

## Using Supabase

1. Create a Supabase project (one for **dev** and one for **prod** is recommended).
2. Run both files in `backend/supabase/migrations/` in order, either with `supabase db push` or by pasting them into the SQL editor.
3. Set up Auth (Site URL, redirect URLs, Google provider) as described in [docs/DEPLOY.md](docs/DEPLOY.md).
4. Fill in the `DEV_` values in `backend/.env` (URL, service-role key, owner emails) and in `frontend/.env` (URL, anon key). Fill in **both** files: each side picks sign-in or demo mode from its own settings.
5. Run `npm run db:seed`, then `npm run dev`. `/api/health` now reports `"dataSource":"supabase","authMode":"supabase"`.

The service-role key stays on the server. RLS is enabled on every table with no public policies, so the browser can never query the tables directly. The browser can read only its own row in `profiles`.

---

## Environments (development vs production)

There is **one `.env` per side**, and each holds both environments:

| File | Development keys | Production keys |
| --- | --- | --- |
| `backend/.env` | `DEV_SUPABASE_URL`, `DEV_SUPABASE_SERVICE_ROLE_KEY`, `DEV_CORS_ORIGINS`, … | `PROD_SUPABASE_URL`, `PROD_SUPABASE_SERVICE_ROLE_KEY`, `PROD_CORS_ORIGINS`, … |
| `frontend/.env` | `VITE_DEV_BACKEND_URL` | `VITE_PROD_BACKEND_URL` |

Start from `backend/.env.example` and `frontend/.env.example`. The backend reads `DEV_<KEY>` or `PROD_<KEY>` first, then falls back to the plain `<KEY>` (shared by both).

**How the app knows where it is** (first match wins), the same rule on both sides:

1. `APP_ENV=development` or `production`. `render.yaml` sets it on each service; keep it **out** of the uploaded `.env`.
2. On Render: a service name ending in `-dev` means development, anything else production.
3. Locally: `npm run dev` means development. A frontend `vite build` means production; `build:dev` means development.

The backend picks its keys at startup (`backend/src/config/env.ts`). The frontend picks its URL at build time (`frontend/vite.config.ts`) and logs `[apex] building for … -> backend …`. Local `npm run dev` always uses the Vite proxy to `http://localhost:4000`.

| | Development | Production |
| --- | --- | --- |
| Rate limits (default) | 2000 req / 500 writes per minute | 300 req / 60 writes per minute |

### Deploying to Render

`render.yaml` is a Blueprint with **four services**: `apex-api` and `apex-command-centre` (production, `prod` branch), plus `apex-api-dev` and `apex-command-centre-dev` (development, `dev` branch). Each API is a Node web service that runs Express and Socket.io on one port. Each client is a static site with an SPA rewrite.

Upload the env files once per service with **Environment → Add from .env**:

- `backend/.env` → `apex-api` **and** `apex-api-dev`
- `frontend/.env` → `apex-command-centre` **and** `apex-command-centre-dev`

Alternatively, add `backend/.env` as a **Secret File** named `.env`; the API also reads `/etc/secrets/.env`. If your service names differ, update the URLs in both `.env` files (`*_CORS_ORIGINS`, `VITE_*_BACKEND_URL`).

---

## Architecture

```
apex-command-centre/
├── shared/   @apex/shared — domain types, zod schemas, business rules (one source of truth)
├── backend/   Express 5 + Socket.io + Supabase
│   └── src/
│       ├── config/        validated env (dev/prod)
│       ├── middleware/    actor, validate (zod), rateLimit, lockGuard, errorHandler
│       ├── routes/        endpoint definitions only (one file per resource)
│       ├── controllers/   HTTP handling + real-time broadcasts
│       ├── services/      business rules (status machines, stock, hand-offs, RBAC)
│       ├── repositories/  storage: Supabase implementation + in-memory implementation
│       ├── realtime/      Socket.io server, LockManager, notifier
│       └── data/seed.ts   fictional demo data
└── frontend/   React 19 + Vite + TypeScript + Tailwind v4 + TanStack Query
    └── src/
        ├── api/           createResource() generic CRUD hooks + resource hooks
        ├── components/    ui/, modal/ (Modal, FormModal, ConfirmModal, DetailsModal),
        │                  data/ (DataView, DataTable, Card, Pagination, Toolbar)
        ├── realtime/      RealtimeProvider, useWorkOrderLock, LockBadge
        └── features/      dashboard, shop, otr, rail, ai, fleet, units, activity
```

**Request flow:** `route → validate(zod) → [lockGuard] → controller → service → repository`. On success, the controller broadcasts `data:changed` over Socket.io and every other client refetches.

### Reusable frontend building blocks

- **`DataView`**: one list component for every screen. It has search (debounced), filters, sort plus asc/desc, a **table/grid toggle** (the choice is remembered per list), and **pagination with 10/20/40/50 rows**. Paging is done server-side.
- **`Card`**: the card for the grid view, with slots for title, badges, body, meta and actions.
- **`FormModal`**: **the same modal for create and edit**. It validates with the same zod schema the API uses, maps server validation errors back onto fields, PATCHes only the changed fields, and asks before discarding unsaved changes.
- **`ConfirmModal`**: delete confirmation. It stays open and shows the server's reason if the delete is refused (for example, "part is used on work orders").
- **`DetailsModal`**: a read-only record view.
- **`createResource()`**: generates `useList / useOne / useCreate / useUpdate / useRemove` with success toasts (*added / updated / deleted*) for any REST resource.
- **`CatalogList`**: a complete CRUD screen (parts, units, customers) built only from the pieces above.

### Real-time collaboration and edit locks

Every editable item is locked while someone edits it: **work orders** (details and part items are locked separately, so two people can work on one at once), **incidents**, **parts**, **units** and **customers**.

1. **Opening an edit form takes the lock** (Socket.io). If someone else already holds it, the form does not open and the user is told who is editing.
2. **Everyone else sees a live badge** ("Jordan is editing") in tables, cards, drawers and detail views. Edit and delete are disabled, and hovering shows who is editing and that it unlocks when they save. Quick actions in the incident drawer (dispatch, status, notes, send to shop) are locked too.
3. **The API enforces it.** Any change or delete from another user gets **423 Locked** (`middleware/lockGuard.ts`), so a stale or tampered UI cannot get around it.
4. **Saving releases it.** A successful save writes the change to the database (Supabase), releases the lock on the server and broadcasts the release, so every badge disappears at once. Cancelling, closing the tab, losing the connection, or 90 s without a heartbeat also release it.
5. **The lock status is also in Supabase.** `public.edit_locks` gets one row per item being edited (who, since when, expires at). The row is deleted when the item is saved or released (`realtime/lockMirror.ts`).

Locks live in the API process (one instance per environment) and are mirrored to Supabase. To run several API instances, move the lock map to Redis and add the Socket.io Redis adapter.

### Security and abuse protection

- **Validation:** zod on every body, query and param. Unknown keys are stripped. List queries accept only **whitelisted sort fields, filter values and page sizes** (10/20/40/50), and these map to fixed column names.
- **SQL injection:** all DB access goes through the supabase-js query builder (parameterised; no SQL strings are built). Free-text search is reduced to a safe character allow-list before it reaches a PostgREST filter. Generic 500s never leak SQL or stack traces.
- **Bandwidth and abuse:** `express-rate-limit` uses separate read and write budgets per IP (`trust proxy` is set for Render), JSON bodies are capped at 100 kB, the query parser is `simple`, responses are gzipped, and the client uses debounced search plus no retries on 4xx.
- **Sockets:** handshakes are validated, connections per IP are capped, each socket has a token-bucket event limit, and `maxHttpBufferSize` is 10 kB.
- **Authentication:** Supabase Auth (email + password, Google). Every `/api` call (except `/api/health`) and every socket handshake needs a valid access token. The token's signature, issuer, audience, expiry and `authenticated` role are verified (`backend/src/auth/authenticator.ts`). The **role comes from `public.profiles`** on the server, so headers sent by a client cannot raise it. Owner emails are promoted only once confirmed. Deployed servers refuse to run in demo mode.
- **CORS is not access control:** it only stops other websites calling the API from a browser. curl and scripts ignore it, which is why every request is authenticated.
- **HTTP hardening:** `helmet` headers, CORS restricted to configured origins and headers, and `x-powered-by` disabled.
- **Database:** RLS is on everywhere, the service-role key stays server-side, there are FK constraints, and generated `priority_rank` columns are used for sorting. Functions run with a fixed empty `search_path`. `adjust_part_stock` can be executed only by `service_role`, and new functions in `public` are not executable by `anon` / `authenticated` by default.

---

## What's real vs simulated

| Functional (real code paths) | Simulated |
| --- | --- |
| Express API, Supabase repository, SQL schema, seed script, **Supabase Auth** (email + password, Google, password reset, server-side roles) | **Demo mode** (local, no Supabase): a persona switcher instead of sign-in. Never allowed on a deployed server. |
| Full CRUD: work orders, part items, incidents, parts, units, customers | **Rail telemetry**: 24 h of readings are generated in `seed.ts`. In production they would be ingested from Carrier Lynx or Thermo King APIs. |
| OTR → Shop, Rail → OTR and Rail → Shop hand-offs, status machines, stock movements | **Apex AI**: briefings and job estimates are deterministic rules (`aiService.ts`) behind an interface an LLM can replace. |
| Real-time sync, collaborative locks, live badges (Socket.io) | **Demo data**: fictional companies, people and units. |
| RBAC (owner / dispatcher / technician), validation, rate limiting | In-memory mode (no Supabase) resets on restart. |

> The Supabase repository is type-checked against the same interface the in-memory repository passes tests with, but it was not run against a live Supabase project while this prototype was built. Run the migration and seed script once to confirm it in your project.

---

## Testing

```bash
npm test
```

The tests cover the full OTR → Shop workflow, the Rail → OTR → Shop chain (as it appears on the unit timeline), part-price permissions, lifecycle rules, RBAC, stock sync on part item edits, catalogue CRUD and in-use protection, whitelisted sort/filter/page-size validation, search sanitising, rate limiting (429), the payload cap (413), security headers, Supabase Auth (missing, forged, expired or wrong-issuer tokens are rejected; the role comes from the profile, never from headers; sockets need a session), and a **two-user Socket.io test**. In that test Alex locks details, Luc is refused (423) but adds part items at the same time, and Luc's badge clears when Alex saves.

See `docs/SUBMISSION.md` for the written answers and `docs/WALKTHROUGH.md` for a video script.
