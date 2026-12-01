# Video walkthrough script (about 8 minutes)

**0:00 – Intro (30 s).** What the Command Centre is: one platform in front of Shop, Rail, OTR and AI. It uses fictional data. Simulated parts: auth personas, rail telemetry, AI.

**0:20 – Guided tour (30 s).** Show the welcome prompt, a few tour steps and the Getting started checklist ticking off as you work. This is how new employees learn the app without training.

**0:50 – Command Centre (1 min).** App tiles with live status. The "Needs your attention" queue is ranked by severity and every item links to the record. Switch the persona to Technician to show the dashboard adapting to the role. Show the incoming units table, recent activity, and Ctrl+K search for "TR-204" opening the unit timeline.

**1:30 – OTR workflow (2 min).**
1. Click **Log breakdown** and submit empty to show zod validation. Fill in TR-307 with an air leak and submit (toast).
2. In the drawer, pick a provider (matched providers are sorted first) and click **Save & dispatch**. The call log updates.
3. Click **Send to shop**. AI pre-fills the labour hours and parts and flags low stock. Create the work order (toast with a link).
4. Back on the dashboard, TR-307 now appears under incoming units.

**3:30 – Collaboration (2 min).** Use two windows side by side (Alex and Luc) on the same work order.
1. Alex clicks **Edit details**. Luc instantly sees the "Alex is editing details" badge and his Edit button is locked.
2. Luc clicks **Edit part items** and adds a brake kit. Alex's totals update live.
3. Alex saves. His badge disappears for Luc.
4. Explain the separate tables, the two locks, the server-side 423, TTL/heartbeat, and release on disconnect.

**5:30 – Lists and CRUD (1 min).** In Parts inventory, show search, the category filter, sort, the table/grid toggle and rows per page (10/20/40/50). Add a part, edit it, then try to delete a part that is in use (the confirm modal shows the server's reason). Delete the new part (toast).

**6:30 – Rail and AI (1 min).** RR-5502's temperature is drifting, shown in the sparkline. Acknowledge the alert, then **Schedule shop repair**. On RR-5510 (low fuel), click **Dispatch roadside help**: it creates a pre-filled OTR incident linked to the alert. Open RR-5510's unit timeline to show alert → incident → work order. Show the AI briefing.

**7:15 – Code tour (45 s).** Show `shared/` (schemas and rules used by both sides), the server layers (routes → controllers → services → repositories), `LockManager` plus `lockGuard`, the client's `createResource`, `DataView`, `FormModal`, and `useWorkOrderLock`. Run `npm test`.

**8:00 – Close.** Three improvements and what's next for production.
