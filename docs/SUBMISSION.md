# Apex Command Centre — written explanation

## Three main improvements

**1. Real-time collaboration on work orders, with section locks.**
In a busy shop, the service writer updates the job (description, labour, status) while the technician or parts person adds parts. If both edit the same record, one person's save overwrites the other's. I split a work order into **details** (`work_orders`) and **part items** (`work_order_parts`, linked by `work_order_id`). Each section has its own Socket.io lock, so two people can work on the same work order at once without overwriting each other. Everyone else sees a live "Alex is editing details" badge, which clears as soon as Alex saves. The API enforces the lock (HTTP 423), so a stale tab can't overwrite someone's work.

**2. One connected workflow across apps instead of four separate tools.**
A roadside breakdown in OTR becomes an *incoming unit* and a pre-filled Shop work order in one step. A rail reefer alert can either **dispatch roadside help** (for example, refuel a reefer in transit before it runs dry), which creates a linked OTR incident, or schedule a shop repair directly. Simulated Apex AI suggests labour hours and parts, and warns when stock is low. Every hand-off stores its link, so each unit has a **unit timeline**. For RR-5510 it reads rail alert → roadside incident → work order, alongside activity from every app. This removes re-keying and the phone calls between dispatch and the shop.

**3. An actionable Command Centre plus faster navigation.**
The dashboard is no longer a set of static counters. It shows a ranked **"Needs your attention"** queue (critical unassigned calls, overdue provider ETAs, rail alerts, incoming units, jobs ready to invoice, low stock). Every item links straight to the record. The queue is **role-aware**: an owner sees everything, a dispatcher sees OTR and Rail first, and a technician sees Shop work. **Ctrl+K global search** jumps to any unit, incident or work order. Every list shares the same search, filter, sort, table/grid view and pagination, so employees learn one pattern for the whole platform.

## Most difficult technical challenge

The hardest part was making **concurrent editing reliable**, not just visually locked.

- **Two scopes, one record.** Locking a whole work order would block the technician from adding parts while the writer edits details. I split the data model (details vs part items, in separate tables) and gave each scope an independent lock.
- **Locks that never get stuck.** Tabs crash and networks drop. Locks have a 90-second TTL renewed by a heartbeat, are released on socket disconnect (unless the same tab has reconnected), and are released by the server automatically when details are saved. A sweeper expires stale locks and broadcasts the change, so badges clear for everyone.
- **The server is the authority.** A `lockGuard` middleware rejects writes from anyone who doesn't hold the lock (423). Each browser tab has its own client id, so the same person in two tabs is handled correctly.
- **A React bug I found while testing.** In a two-browser Playwright run, the lock was released immediately after being acquired. The hook's unmount cleanup depended on the whole realtime context object. That object changes on every lock update, so React ran the cleanup and released the lock. I fixed it by depending only on the stable callbacks. An automated two-user Socket.io test now covers the full scenario.

## What is functional and what is simulated

**Functional:** part item quantity and unit price editing (only owners and dispatchers can change prices; the server enforces this), the Express API (routes → controllers → services → repositories), the Supabase repository and SQL migration (RLS, FKs, sequences, an atomic stock function), and full CRUD for work orders, part items, incidents, parts, units and customers. Also: OTR → Shop and Rail → Shop hand-offs, status machines and business rules, stock movements, server-side search/sort/filter/pagination, zod validation on both client and server, RBAC, rate limiting and other abuse protection, Socket.io real-time refresh, collaborative locks and badges, toasts, and the responsive UI.

**Simulated:**
- **Authentication.** A persona switcher sends identity headers. It would be replaced by Supabase Auth.
- **Rail telemetry.** Generated readings stand in for OEM telematics.
- **Apex AI.** It is deterministic and rule-based, with no LLM connected.
- **Demo data.** All of it is fictional.
- **In-memory mode.** Without Supabase credentials, data resets on restart.

## What I would improve next for production

1. **Supabase Auth plus per-user roles**, with RLS policies, so the database also enforces access rather than only the API.
2. **Transactions** for multi-step writes. A Postgres function would make convert-to-work-order, part item plus stock change, and similar steps atomic. Optimistic concurrency (`updated_at` checks) would act as a second safety net.
3. **Horizontal scale:** move locks to Redis and use the Socket.io Redis adapter, add structured logging (pino), Sentry, and per-user rate limits.
4. **Real integrations:** telematics ingestion (Carrier Lynx / Thermo King) on a schedule, provider dispatch via SMS (Twilio), PDF estimates and invoices, and QuickBooks sync.
5. **Apex AI on a real model** behind the existing `AiService` interface, grounded in Apex's own repair history, with human approval of suggestions.
6. **Shop depth:** technician time clocks, purchase orders and vendor ordering for parts, photo inspections (DVIR) from a mobile app, and an offline-first technician mobile app.
7. **Quality:** Playwright E2E tests in CI, component tests, and an accessibility audit.

## Tools used

- **Stack:** React 19, Vite, TypeScript, Tailwind CSS v4, TanStack Query, React Router, Node.js, Express 5, Socket.io, Supabase (Postgres), zod, Vitest, Supertest, Playwright (screenshots and two-user checks).
- **Open-source libraries** (MIT/ISC/Apache, unmodified): lucide-react, clsx, tailwind-merge, helmet, compression, cors, express-rate-limit, dotenv, tsup, tsx.
- **AI assistance:** Claude (Anthropic) was used for research, scaffolding, code generation and review. I reviewed, tested and can explain and maintain every part of the code.
