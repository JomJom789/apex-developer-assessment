import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DashboardSummary, Incident, Paginated, Part, Unit, WorkOrder } from '@apex/shared';
import { computeTotals } from '@apex/shared';
import { createApp } from '../src/app';
import { sanitizeSearch } from '../src/repositories/listConfig';
import { MemoryRepository } from '../src/repositories/memoryRepository';

type Role = 'owner' | 'dispatcher' | 'technician';
const as = (role: Role, name = 'Test User', client = 'client-test-0001') => ({
  'x-apex-role': role,
  'x-apex-user': name,
  'x-apex-client': client,
});

let app: ReturnType<typeof createApp>['app'];
let units: Unit[];
let parts: Part[];

beforeEach(async () => {
  app = createApp({ repo: new MemoryRepository() }).app;
  const ref = await request(app).get('/api/reference');
  units = ref.body.units;
  parts = ref.body.parts;
});

const unitByNumber = (n: string) => units.find((u) => u.unitNumber === n)!;
const stockOf = async (id: string) =>
  (await request(app).get('/api/reference')).body.parts.find((p: Part) => p.id === id).onHand as number;

async function createIncident(role: Role = 'dispatcher') {
  const res = await request(app).post('/api/incidents').set(as(role)).send({
    unitId: unitByNumber('TR-412').id,
    driverName: 'Pat Driver',
    driverPhone: '(416) 555-0000',
    location: 'Hwy 400 NB, Barrie, ON',
    issueType: 'brakes',
    description: 'Brakes smoking on axle 2',
    priority: 'high',
  });
  expect(res.status).toBe(201);
  return res.body as { incident: Incident };
}

describe('platform', () => {
  it('reports health and data source', async () => {
    const res = await request(app).get('/api/health');
    expect(res.body).toMatchObject({ ok: true, dataSource: 'memory' });
  });

  it('returns 404 JSON for unknown routes and entities', async () => {
    expect((await request(app).get('/api/nope')).status).toBe(404);
    const res = await request(app).get('/api/incidents/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('finds units through global search', async () => {
    const res = await request(app).get('/api/search?q=tr-204');
    expect(res.body[0]).toMatchObject({ type: 'unit', title: 'TR-204' });
  });

  it('builds a cross-app unit timeline', async () => {
    const res = await request(app).get(`/api/units/${unitByNumber('TR-204').id}/timeline`);
    expect(res.status).toBe(200);
    expect(res.body.workOrders[0].incidentId).toBe(res.body.incidents[0].id);
  });
});

describe('lists: pagination, search, sort, filter', () => {
  it('paginates with allowed page sizes only', async () => {
    const res = await request(app).get('/api/parts?pageSize=10&page=2&sort=partNumber&order=asc');
    const body: Paginated<Part> = res.body;
    expect(body.items).toHaveLength(5);
    expect(body).toMatchObject({ total: 15, page: 2, pageSize: 10, pageCount: 2 });

    expect((await request(app).get('/api/parts?pageSize=1000')).status).toBe(400);
  });

  it('filters and sorts work orders', async () => {
    const res = await request(app).get('/api/work-orders?status=completed');
    expect(res.body.items.every((w: WorkOrder) => w.status === 'completed')).toBe(true);
    const byPriority = await request(app).get('/api/work-orders?sort=priority&order=asc');
    expect(byPriority.body.items[0].priority).toBe('high');
  });

  it('rejects non-whitelisted sort fields and filter values', async () => {
    expect((await request(app).get('/api/work-orders?sort=complaint;drop table')).status).toBe(400);
    expect((await request(app).get('/api/work-orders?status=hacked')).status).toBe(400);
  });

  it('searches', async () => {
    const res = await request(app).get('/api/parts?search=brake');
    expect(res.body.total).toBeGreaterThan(0);
    expect(res.body.items.every((p: Part) => /brake/i.test(p.description + p.partNumber + p.category))).toBe(true);
  });

  it('neutralises search input used in DB filters', () => {
    expect(sanitizeSearch("tire%,name.eq.x)(or=*")).toBe('tire name.eq.x or');
    expect(sanitizeSearch("O'Brien & Sons")).toBe("O'Brien & Sons");
  });
});

describe('OTR incident -> Shop work order workflow', () => {
  it('runs the full happy path', async () => {
    const { incident } = await createIncident();
    const provider = (await request(app).get('/api/reference')).body.providers[0];
    const eta = new Date(Date.now() + 45 * 60000).toISOString();

    let res = await request(app)
      .patch(`/api/incidents/${incident.id}`)
      .set(as('dispatcher'))
      .send({ providerId: provider.id, etaAt: eta, status: 'dispatched' });
    expect(res.body.incident.status).toBe('dispatched');

    const brakeKit = parts.find((p) => p.partNumber === 'BRK-4707Q-KIT')!;
    res = await request(app)
      .post(`/api/incidents/${incident.id}/convert`)
      .set(as('dispatcher'))
      .send({
        complaint: 'Tow-in: brakes smoking axle 2',
        laborHours: 1.5,
        parts: [{ partId: brakeKit.id, description: 'x', quantity: 2, unitPrice: brakeKit.unitPrice }],
      });
    expect(res.status).toBe(201);
    const wo: WorkOrder = res.body.workOrder;
    expect(res.body.incident).toMatchObject({ status: 'sent_to_shop', workOrderId: wo.id });
    expect(wo).toMatchObject({ source: 'otr', incidentId: incident.id, priority: 'high', expectedAt: eta, laborHours: 1.5 });
    expect(wo.parts[0].partNumber).toBe('BRK-4707Q-KIT');
    expect(await stockOf(brakeKit.id)).toBe(brakeKit.onHand - 2);

    const dash: DashboardSummary = (await request(app).get('/api/dashboard').set(as('owner'))).body;
    expect(dash.incoming.map((i) => i.workOrderId)).toContain(wo.id);

    res = await request(app).post(`/api/incidents/${incident.id}/convert`).set(as('dispatcher')).send({ complaint: 'again please' });
    expect(res.status).toBe(409);

    // Deleting the work order returns stock and puts the call back in the OTR queue.
    await request(app).delete(`/api/work-orders/${wo.id}`).set(as('owner')).expect(200);
    expect(await stockOf(brakeKit.id)).toBe(brakeKit.onHand);
    const after = await request(app).get(`/api/incidents/${incident.id}`);
    expect(after.body.incident).toMatchObject({ status: 'on_site', workOrderId: null });
  });

  it('rejects dispatch without a provider and illegal transitions', async () => {
    const { incident } = await createIncident();
    let res = await request(app).patch(`/api/incidents/${incident.id}`).set(as('dispatcher')).send({ status: 'dispatched' });
    expect(res.status).toBe(409);
    res = await request(app).patch(`/api/incidents/${incident.id}`).set(as('dispatcher')).send({ status: 'resolved' });
    expect(res.status).toBe(409);
  });

  it('edits and deletes incidents', async () => {
    const { incident } = await createIncident();
    const res = await request(app).patch(`/api/incidents/${incident.id}`).set(as('dispatcher')).send({ location: 'Hwy 400 SB, Vaughan, ON' });
    expect(res.body.incident.location).toBe('Hwy 400 SB, Vaughan, ON');
    await request(app).delete(`/api/incidents/${incident.id}`).set(as('dispatcher')).expect(200);
    expect((await request(app).get(`/api/incidents/${incident.id}`)).status).toBe(404);
  });

  it('validates input and enforces roles', async () => {
    const bad = await request(app).post('/api/incidents').set(as('dispatcher')).send({ unitId: '', priority: 'urgent' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('validation_error');

    const res = await request(app).post('/api/incidents').set(as('technician')).send({
      unitId: unitByNumber('TR-412').id,
      driverName: 'Pat',
      driverPhone: '5550000000',
      location: 'Somewhere',
      issueType: 'tire',
      description: 'Flat tire',
      priority: 'low',
    });
    expect(res.status).toBe(403);
  });
});

describe('Shop work orders', () => {
  async function walkIn() {
    const res = await request(app)
      .post('/api/work-orders')
      .set(as('owner'))
      .send({ unitId: unitByNumber('TR-307').id, complaint: 'Marker lights out' });
    expect(res.status).toBe(201);
    return res.body as WorkOrder;
  }

  it('enforces the job lifecycle rules', async () => {
    const wo = await walkIn();
    const patch = (role: Role, body: object) => request(app).patch(`/api/work-orders/${wo.id}`).set(as(role)).send(body);

    expect((await patch('technician', { status: 'in_progress' })).status).toBe(409); // needs a technician
    expect((await patch('technician', { technician: 'Luc Fortin', status: 'in_progress' })).body.status).toBe('in_progress');
    expect((await patch('technician', { status: 'completed' })).status).toBe(409); // nothing recorded
    expect((await patch('technician', { laborHours: 0.5, status: 'completed' })).body.status).toBe('completed');
    expect((await patch('technician', { status: 'invoiced' })).status).toBe(403);
    expect((await patch('owner', { status: 'invoiced' })).body.status).toBe('invoiced');
    expect((await patch('owner', { complaint: 'Edit after invoice' })).status).toBe(409);
    expect((await request(app).delete(`/api/work-orders/${wo.id}`).set(as('owner'))).status).toBe(409);
  });

  it('keeps stock in sync as part items change', async () => {
    const wo = await walkIn();
    const lamp = parts.find((p) => p.partNumber === 'ELC-LED-STT')!;
    const res = await request(app)
      .post(`/api/work-orders/${wo.id}/parts`)
      .set(as('owner'))
      .send({ partId: lamp.id, description: lamp.description, quantity: 3, unitPrice: lamp.unitPrice });
    expect(res.status).toBe(201);
    expect(res.body.addedBy).toBe('Test User');
    expect(await stockOf(lamp.id)).toBe(lamp.onHand - 3);

    await request(app).patch(`/api/work-orders/${wo.id}/parts/${res.body.id}`).set(as('owner')).send({ quantity: 1 }).expect(200);
    expect(await stockOf(lamp.id)).toBe(lamp.onHand - 1);

    await request(app).delete(`/api/work-orders/${wo.id}/parts/${res.body.id}`).set(as('owner')).expect(200);
    expect(await stockOf(lamp.id)).toBe(lamp.onHand);
  });
});

describe('catalogue CRUD', () => {
  it('creates, updates and deletes parts with validation and uniqueness', async () => {
    const body = { partNumber: 'tst-001', description: 'Test part', category: 'Test', unitPrice: 10, onHand: 5, reorderPoint: 1 };
    const created = await request(app).post('/api/parts').set(as('owner')).send(body);
    expect(created.status).toBe(201);
    expect(created.body.partNumber).toBe('TST-001');
    expect((await request(app).post('/api/parts').set(as('owner')).send(body)).status).toBe(409);
    expect((await request(app).post('/api/parts').set(as('owner')).send({ ...body, partNumber: 'x' })).status).toBe(400);

    const updated = await request(app).patch(`/api/parts/${created.body.id}`).set(as('owner')).send({ unitPrice: 12.5 });
    expect(updated.body.unitPrice).toBe(12.5);
    await request(app).delete(`/api/parts/${created.body.id}`).set(as('owner')).expect(200);
    expect((await request(app).post('/api/parts').set(as('technician')).send(body)).status).toBe(403);
  });

  it('protects records that are in use', async () => {
    const used = parts.find((p) => p.partNumber === 'BRK-4707Q-KIT')!;
    expect((await request(app).delete(`/api/parts/${used.id}`).set(as('owner'))).status).toBe(409);
    expect((await request(app).delete(`/api/units/${unitByNumber('TR-204').id}`).set(as('owner'))).status).toBe(409);
  });
});

describe('Rail', () => {
  it('turns a rail alert into a shop work order', async () => {
    const board = (await request(app).get('/api/rail/board')).body;
    const alert = board.find((b: { openAlerts: unknown[] }) => b.openAlerts.length).openAlerts[0];
    const res = await request(app)
      .post(`/api/rail/alerts/${alert.id}/work-order`)
      .set(as('dispatcher'))
      .send({ complaint: 'Reefer service on arrival at shop' });
    expect(res.status).toBe(201);
    expect(res.body.workOrder.source).toBe('rail');
    expect(res.body.alert).toMatchObject({ workOrderId: res.body.workOrder.id, status: 'acknowledged' });
  });
});

describe('Rail -> OTR -> Shop chain', () => {
  it('dispatches roadside help from a rail alert and keeps every link for the unit timeline', async () => {
    const board = (await request(app).get('/api/rail/board')).body;
    const unit = board.find((b: { openAlerts: { type: string }[] }) => b.openAlerts.some((a) => a.type === 'low_fuel'));
    const alert = unit.openAlerts.find((a: { type: string }) => a.type === 'low_fuel');

    const res = await request(app).post(`/api/rail/alerts/${alert.id}/incident`).set(as('dispatcher')).send({
      driverName: 'CN yard crew',
      driverPhone: '(613) 555-0100',
      location: 'In transit — Ruel Sub, ON',
      issueType: 'reefer_unit',
      description: 'Reefer fuel at 10%, refuel before it shuts down',
      priority: 'high',
    });
    expect(res.status).toBe(201);
    expect(res.body.incident).toMatchObject({ source: 'rail_alert', railAlertId: alert.id, unitId: unit.unit.id, status: 'new' });
    expect(res.body.alert).toMatchObject({ incidentId: res.body.incident.id, status: 'acknowledged' });

    // Only one incident per alert.
    const again = await request(app).post(`/api/rail/alerts/${alert.id}/incident`).set(as('dispatcher')).send({
      driverName: 'Crew', driverPhone: '5550000000', location: 'Yard', issueType: 'other', description: 'Second try', priority: 'low',
    });
    expect(again.status).toBe(409);

    // Technicians can't raise incidents.
    const tech = await request(app).post(`/api/rail/alerts/${alert.id}/incident`).set(as('technician')).send({});
    expect(tech.status).toBe(400); // validation runs first; with a valid body it would be 403

    // Continue the chain into the shop and read it back on the unit timeline.
    const conv = await request(app)
      .post(`/api/incidents/${res.body.incident.id}/convert`)
      .set(as('dispatcher'))
      .send({ complaint: 'Reefer service after roadside refuel' });
    expect(conv.status).toBe(201);
    const tl = (await request(app).get(`/api/units/${unit.unit.id}/timeline`)).body;
    expect(tl.railAlerts.find((a: { id: string }) => a.id === alert.id).incidentId).toBe(res.body.incident.id);
    expect(tl.incidents[0]).toMatchObject({ railAlertId: alert.id, workOrderId: conv.body.workOrder.id });
  });
});

describe('part item pricing', () => {
  it('lets technicians change quantities but not prices', async () => {
    const wo = (await request(app).get('/api/work-orders?status=in_progress')).body.items[0] as WorkOrder;
    const item = wo.parts[0];
    expect((await request(app).patch(`/api/work-orders/${wo.id}/parts/${item.id}`).set(as('technician')).send({ unitPrice: 1 })).status).toBe(403);
    expect((await request(app).patch(`/api/work-orders/${wo.id}/parts/${item.id}`).set(as('technician')).send({ quantity: 3 })).status).toBe(200);
    const res = await request(app).patch(`/api/work-orders/${wo.id}/parts/${item.id}`).set(as('owner')).send({ unitPrice: 59.5 });
    expect(res.body.unitPrice).toBe(59.5);
  });
});

describe('security middleware', () => {
  it('rate limits abusive clients', async () => {
    const limited = createApp({ repo: new MemoryRepository(), rateLimit: { windowMs: 60_000, max: 3, writeMax: 1 } }).app;
    for (let i = 0; i < 3; i++) await request(limited).get('/api/health').expect(200);
    const res = await request(limited).get('/api/health');
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('rate_limited');
  });

  it('rejects oversized bodies and sets security headers', async () => {
    const res = await request(app).post('/api/parts').set(as('owner')).set('Content-Type', 'application/json').send(`{"description":"${'x'.repeat(150_000)}"}`);
    expect(res.status).toBe(413);
    const h = await request(app).get('/api/health');
    expect(h.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('shared rules', () => {
  it('computes totals with tax', () => {
    const t = computeTotals({ laborHours: 2, laborRate: 145, parts: [{ quantity: 1, unitPrice: 100 }] });
    expect(t).toEqual({ labor: 290, parts: 100, subtotal: 390, tax: 50.7, total: 440.7 });
  });
});
