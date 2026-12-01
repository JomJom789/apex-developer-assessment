# Brief analysis and research notes

## Reading the brief
- **Scoring:** technical execution 35% and functionality 25% outweigh design (10%). The priority is a working, well-structured workflow over extra screens.
- **Required:** a dashboard covering all four apps, navigation into each app and back, one working workflow, three improvements, React + TypeScript, a README, a video, and written answers.
- **Ownership:** code written for this project transfers to Apex on payment. Nothing was copied from other employers' products. Third-party libraries are listed in SUBMISSION.md.

## How the industry does it
- **Heavy-duty shop software** (e.g. Fullbay): the work order is the centre. It holds labour and parts lines, tracks parts against service orders with markup, and runs estimates → approval → invoice, with inventory across locations and vendor ordering.
- **Breakdown management** (e.g. Trimble Road Call, ServiCase): log a case, find a provider by service type and rating, dispatch, track the ETA through to completion, and create vendor repair orders from the case.
- **Reefer telematics** (e.g. Carrier Lynx, Thermo King TracKing, Samsara): alerts on temperature deviation, low fuel and unit alarms with severity levels. Fuel monitoring is used specifically to avoid emergency callouts.

## Mapping from Intelligent Engineer (patterns only, no code reused)
| Intelligent Engineer | Apex prototype |
| --- | --- |
| Jobs with job items | Work orders (details) + part items in a separate table |
| Quote → job conversion | OTR incident → work order, rail alert → work order |
| Dispatcher / engineer RBAC, hidden job costing | Owner / dispatcher / technician; technicians can't see pricing or invoice |
| Invoices / PDF | Totals with tax now; PDF and QuickBooks listed as next steps |
| AI diagnostics | Simulated Apex AI suggests labour and parts per issue type |
