import { randomUUID } from 'node:crypto';
import type {
  ActivityItem,
  Customer,
  Incident,
  IncidentEvent,
  Part,
  RailAlert,
  RailReading,
  ServiceProvider,
  Unit,
  WorkOrder,
  WorkOrderPart,
} from '@apex/shared';
import { SHOP_LABOR_RATE } from '@apex/shared';

/**
 * Fictional demo data. All companies, people, phone numbers and VINs are made up.
 * Timestamps are generated relative to `now` so the demo always looks "live".
 * Used by the in-memory repository and by `npm run db:seed` for Supabase.
 */

export interface SeedData {
  customers: Customer[];
  units: Unit[];
  providers: ServiceProvider[];
  parts: Part[];
  incidents: Incident[];
  incidentEvents: IncidentEvent[];
  workOrders: WorkOrder[];
  railAlerts: RailAlert[];
  railReadings: RailReading[];
  activity: ActivityItem[];
  counters: { incident: number; work_order: number };
}

/** Small deterministic PRNG so telemetry looks the same on every restart. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSeed(now: Date = new Date()): SeedData {
  const t = (minutesFromNow: number) =>
    new Date(now.getTime() + minutesFromNow * 60_000).toISOString();
  const id = () => randomUUID();

  /* ---------- Customers ---------- */
  const cust = (name: string, contactName: string, phone: string, email: string): Customer => ({
    id: id(),
    name,
    contactName,
    phone,
    email,
  });
  const northline = cust('Northline Foods Logistics', 'Dana Whitford', '(416) 555-0141', 'dispatch@northline.example');
  const greatLakes = cust('Great Lakes Cold Chain', 'Marc Thibault', '(514) 555-0188', 'ops@glcoldchain.example');
  const prairie = cust('Prairie Express Freight', 'Ravi Sandhu', '(403) 555-0122', 'fleet@prairieexpress.example');
  const maritime = cust('Maritime Produce Carriers', 'Erin MacLeod', '(902) 555-0176', 'service@maritimeproduce.example');
  const customers = [northline, greatLakes, prairie, maritime];

  /* ---------- Units ---------- */
  const unit = (
    unitNumber: string,
    type: Unit['type'],
    customerId: string,
    make: string,
    model: string,
    year: number,
    vin: string,
  ): Unit => ({ id: id(), unitNumber, type, customerId, make, model, year, vin });

  const tr204 = unit('TR-204', 'dry_van', northline.id, 'Great Dane', 'Champion CL', 2019, '1GRAA0621KW000204');
  const tr307 = unit('TR-307', 'dry_van', prairie.id, 'Wabash', 'DuraPlate', 2021, '1JJV532D1ML000307');
  const tr412 = unit('TR-412', 'dry_van', prairie.id, 'Stoughton', 'Composite', 2018, '1DW1A5329JS000412');
  const rf118 = unit('RF-118', 'reefer_trailer', greatLakes.id, 'Utility', '3000R', 2022, '1UYVS2531NM000118');
  const rf121 = unit('RF-121', 'reefer_trailer', maritime.id, 'Hyundai Translead', 'ThermoTech', 2020, '3H3V532C1LT000121');
  const fb090 = unit('FB-090', 'flatbed', northline.id, 'Fontaine', 'Infinity', 2017, '13N148203H1000090');
  const rr5501 = unit('RR-5501', 'rail_reefer', greatLakes.id, 'Trinity', '72ft Mech Reefer', 2016, 'RAIL-ARMN-765501');
  const rr5502 = unit('RR-5502', 'rail_reefer', greatLakes.id, 'Trinity', '72ft Mech Reefer', 2016, 'RAIL-ARMN-765502');
  const rr5507 = unit('RR-5507', 'rail_reefer', maritime.id, 'Greenbrier', '64ft Reefer', 2019, 'RAIL-ARMN-765507');
  const rr5510 = unit('RR-5510', 'rail_reefer', northline.id, 'Greenbrier', '64ft Reefer', 2020, 'RAIL-ARMN-765510');
  const rr5514 = unit('RR-5514', 'rail_reefer', northline.id, 'Trinity', '72ft Mech Reefer', 2018, 'RAIL-ARMN-765514');
  const units = [tr204, tr307, tr412, rf118, rf121, fb090, rr5501, rr5502, rr5507, rr5510, rr5514];

  /* ---------- Service providers ---------- */
  const provider = (
    name: string,
    city: string,
    region: string,
    services: ServiceProvider['services'],
    phone: string,
    rating: number,
    avgResponseMins: number,
  ): ServiceProvider => ({ id: id(), name, city, region, services, phone, rating, avgResponseMins });

  const providers = [
    provider('401 Mobile Truck & Trailer', 'Mississauga', 'ON', ['tire', 'brakes', 'air_leak', 'lights_electrical', 'landing_gear'], '(905) 555-0110', 4.8, 45),
    provider('Rive-Sud Remorquage', 'Brossard', 'QC', ['tire', 'brakes', 'air_leak', 'suspension', 'other'], '(450) 555-0133', 4.5, 60),
    provider('ColdFix Reefer Roadside', 'London', 'ON', ['reefer_unit', 'lights_electrical'], '(519) 555-0160', 4.9, 75),
    provider('Hwy 17 Fleet Services', 'Sudbury', 'ON', ['tire', 'brakes', 'air_leak', 'suspension', 'landing_gear', 'other'], '(705) 555-0119', 4.2, 90),
    provider('Lakeshore Diesel & Tire', 'Buffalo', 'NY', ['tire', 'brakes', 'air_leak', 'lights_electrical'], '(716) 555-0105', 4.6, 50),
  ];
  const [p401, pRiveSud] = providers;

  /* ---------- Parts ---------- */
  const part = (
    partNumber: string,
    description: string,
    category: string,
    unitPrice: number,
    onHand: number,
    reorderPoint: number,
  ): Part => ({ id: id(), partNumber, description, category, unitPrice, onHand, reorderPoint });

  const parts = [
    part('TIR-11R22.5-DR', 'Tire 11R22.5 trailer, 16-ply', 'Tires', 465, 14, 8),
    part('TIR-295-75-22.5', 'Tire 295/75R22.5 trailer, 14-ply', 'Tires', 432, 3, 6),
    part('BRK-4707Q-KIT', 'Brake shoe kit 4707Q (axle set)', 'Brakes', 189, 9, 4),
    part('BRK-DRUM-3600A', 'Brake drum 16.5 x 7', 'Brakes', 248, 4, 4),
    part('BRK-CHB-3030', 'Brake chamber 30/30 long stroke', 'Brakes', 96, 11, 6),
    part('AIR-GLAD-SET', 'Gladhand seal + coupler set', 'Air system', 34, 22, 10),
    part('AIR-LINE-15', 'Air line coil 15 ft (pair)', 'Air system', 58, 7, 5),
    part('AIR-VLV-RELAY', 'Relay valve R-12 style', 'Air system', 112, 2, 3),
    part('ELC-LED-STT', 'LED stop/tail/turn lamp 4"', 'Electrical', 27, 40, 15),
    part('ELC-7WAY-PLUG', '7-way nosebox receptacle', 'Electrical', 64, 6, 4),
    part('SUS-AIRBAG-9781', 'Suspension air spring', 'Suspension', 138, 5, 4),
    part('LDG-GEAR-KIT', 'Landing gear crank handle + gearbox kit', 'Landing gear', 214, 2, 2),
    part('RFR-BELT-SET', 'Reefer unit belt set', 'Reefer', 88, 8, 4),
    part('RFR-ALT-12V', 'Reefer alternator 12V 65A', 'Reefer', 395, 1, 2),
    part('RFR-FILTER-SVC', 'Reefer service filter kit (fuel/oil/air)', 'Reefer', 126, 10, 5),
  ];
  const partBy = (pn: string) => parts.find((p) => p.partNumber === pn)!;

  /* ---------- Work orders ---------- */
  const workOrders: WorkOrder[] = [];
  let woSeq = 2301;
  const mkWorkOrder = (
    data: Omit<WorkOrder, 'id' | 'number' | 'parts' | 'createdAt' | 'updatedAt' | 'laborRate'> & {
      createdMins: number;
      parts: Omit<WorkOrderPart, 'id' | 'workOrderId' | 'createdAt' | 'addedBy'>[];
    },
  ): WorkOrder => {
    const woId = id();
    const { createdMins, parts: items, ...rest } = data;
    const wo: WorkOrder = {
      ...rest,
      laborRate: SHOP_LABOR_RATE,
      id: woId,
      number: `WO-${woSeq++}`,
      parts: items.map((p, i) => ({
        ...p,
        id: id(),
        workOrderId: woId,
        addedBy: rest.createdBy,
        createdAt: t(createdMins + i),
      })),
      createdAt: t(createdMins),
      updatedAt: t(Math.min(createdMins + 30, 0)),
    };
    workOrders.push(wo);
    return wo;
  };
  const partLine = (pn: string, qty: number) => {
    const p = partBy(pn);
    return {
      description: p.description,
      partId: p.id,
      partNumber: p.partNumber,
      quantity: qty,
      unitPrice: p.unitPrice,
    };
  };

  const woBrakes = mkWorkOrder({
    unitId: tr412.id,
    customerId: prairie.id,
    source: 'walk_in',
    incidentId: null,
    railAlertId: null,
    complaint: 'Annual inspection — brakes out of adjustment on axle 2, both sides.',
    priority: 'medium',
    status: 'completed',
    technician: 'Luc Fortin',
    bay: 'Bay 2',
    expectedAt: null,
    checkedInAt: t(-26 * 60),
    createdBy: 'Sam Okafor',
    createdMins: -26 * 60,
    laborHours: 5,
    parts: [partLine('BRK-4707Q-KIT', 1), partLine('BRK-CHB-3030', 2)],
  });
  mkWorkOrder({
    unitId: rf121.id,
    customerId: maritime.id,
    source: 'walk_in',
    incidentId: null,
    railAlertId: null,
    complaint: 'Reefer not holding setpoint, alternator warning light on.',
    priority: 'high',
    status: 'waiting_parts',
    technician: 'Priya Natarajan',
    bay: 'Bay 4',
    expectedAt: null,
    checkedInAt: t(-9 * 60),
    createdBy: 'Sam Okafor',
    createdMins: -9 * 60,
    laborHours: 1.5,
    parts: [partLine('RFR-ALT-12V', 1), partLine('RFR-BELT-SET', 1)],
  });
  mkWorkOrder({
    unitId: fb090.id,
    customerId: northline.id,
    source: 'walk_in',
    incidentId: null,
    railAlertId: null,
    complaint: 'Lights intermittent, 7-way receptacle corroded.',
    priority: 'low',
    status: 'in_progress',
    technician: 'Luc Fortin',
    bay: 'Bay 1',
    expectedAt: null,
    checkedInAt: t(-3 * 60),
    createdBy: 'Sam Okafor',
    createdMins: -3 * 60,
    laborHours: 1,
    parts: [partLine('ELC-7WAY-PLUG', 1), partLine('ELC-LED-STT', 2)],
  });

  /* ---------- Incidents ---------- */
  const incidents: Incident[] = [];
  const incidentEvents: IncidentEvent[] = [];
  let incSeq = 1041;
  const ev = (incidentId: string, type: IncidentEvent['type'], message: string, actor: string, mins: number) =>
    incidentEvents.push({ id: id(), incidentId, type, message, actor, at: t(mins) });

  const mkIncident = (
    data: Omit<Incident, 'id' | 'number' | 'createdAt' | 'updatedAt'> & { createdMins: number },
  ): Incident => {
    const { createdMins, ...rest } = data;
    const inc: Incident = {
      ...rest,
      id: id(),
      number: `OTR-${incSeq++}`,
      createdAt: t(createdMins),
      updatedAt: t(createdMins + 10),
    };
    incidents.push(inc);
    ev(inc.id, 'created', `Incident logged (${rest.source === 'phone' ? 'driver call' : rest.source})`, rest.createdBy, createdMins);
    return inc;
  };

  // 1. Resolved roadside earlier (created first so numbering is chronological)
  const incResolved = mkIncident({
    unitId: tr412.id,
    customerId: prairie.id,
    driverName: 'Wes Kowalski',
    driverPhone: '(780) 555-0110',
    location: 'Hwy 11 NB near North Bay, ON',
    issueType: 'lights_electrical',
    description: 'Left marker and turn lamps out, pulled over by MTO inspector.',
    priority: 'medium',
    status: 'resolved',
    source: 'phone',
    providerId: providers[3].id,
    etaAt: t(-5 * 60),
    workOrderId: null,
    railAlertId: null,
    createdBy: 'Alex Moreau',
    createdMins: -6 * 60,
  });
  ev(incResolved.id, 'provider_assigned', `${providers[3].name} assigned`, 'Alex Moreau', -350);
  ev(incResolved.id, 'status_change', 'Status: On site → Resolved', 'Alex Moreau', -4 * 60);
  ev(incResolved.id, 'note', 'Replaced 2 LED lamps roadside. Driver cleared by inspector.', 'Alex Moreau', -4 * 60);

  // 2. Towed to shop earlier today -> already converted to an incoming work order
  const incTowed = mkIncident({
    unitId: tr204.id,
    customerId: northline.id,
    driverName: 'Gord Ellison',
    driverPhone: '(647) 555-0192',
    location: 'Hwy 401 EB near Exit 346, Mississauga, ON',
    issueType: 'tire',
    description: 'Blowout on trailer axle 1 right outer, rim damage suspected. Driver on shoulder.',
    priority: 'high',
    status: 'sent_to_shop',
    source: 'phone',
    providerId: p401.id,
    etaAt: t(-95),
    workOrderId: null,
    railAlertId: null,
    createdBy: 'Alex Moreau',
    createdMins: -150,
  });
  ev(incTowed.id, 'provider_assigned', `${p401.name} assigned`, 'Alex Moreau', -140);
  ev(incTowed.id, 'status_change', 'Status: New → Dispatched', 'Alex Moreau', -139);
  ev(incTowed.id, 'status_change', 'Status: Dispatched → En route', 'Alex Moreau', -120);
  ev(incTowed.id, 'note', 'Provider reports rim cracked — cannot repair roadside, towing to Apex Shop.', 'Alex Moreau', -90);

  const woIncoming = mkWorkOrder({
    unitId: tr204.id,
    customerId: northline.id,
    source: 'otr',
    incidentId: incTowed.id,
    railAlertId: null,
    complaint: `Tow-in from ${incTowed.number}: blowout axle 1 R/O, cracked rim. Inspect hub & brake on same wheel end.`,
    priority: 'high',
    status: 'open',
    technician: null,
    bay: null,
    expectedAt: t(40),
    checkedInAt: null,
    createdBy: 'Alex Moreau',
    createdMins: -88,
    laborHours: 1,
    parts: [partLine('TIR-11R22.5-DR', 1)],
  });
  incTowed.workOrderId = woIncoming.id;
  ev(incTowed.id, 'converted', `Converted to Shop work order ${woIncoming.number}`, 'Alex Moreau', -88);

  // 3. Live call, provider en route
  const incEnRoute = mkIncident({
    unitId: tr307.id,
    customerId: prairie.id,
    driverName: 'Simone Carter',
    driverPhone: '(587) 555-0167',
    location: 'Autoroute 20 WB, km 98, Drummondville, QC',
    issueType: 'air_leak',
    description: 'Audible air leak at trailer gladhands, pressure dropping, trailer brakes dragging.',
    priority: 'high',
    status: 'en_route',
    source: 'phone',
    providerId: pRiveSud.id,
    etaAt: t(-10), // ETA already passed -> overdue
    workOrderId: null,
    railAlertId: null,
    createdBy: 'Alex Moreau',
    createdMins: -75,
  });
  ev(incEnRoute.id, 'provider_assigned', `${pRiveSud.name} assigned`, 'Alex Moreau', -70);
  ev(incEnRoute.id, 'status_change', 'Status: New → Dispatched', 'Alex Moreau', -69);
  ev(incEnRoute.id, 'status_change', 'Status: Dispatched → En route', 'Alex Moreau', -55);

  // 4. Brand-new call, nobody assigned
  const incNew = mkIncident({
    unitId: rf118.id,
    customerId: greatLakes.id,
    driverName: 'Tomás Rivera',
    driverPhone: '(289) 555-0148',
    location: 'Hwy 403 WB at Hwy 6, Hamilton, ON',
    issueType: 'reefer_unit',
    description: 'Reefer shutting down every 10 minutes, display showing high head pressure. Load: dairy, setpoint 2°C.',
    priority: 'critical',
    status: 'new',
    source: 'phone',
    providerId: null,
    etaAt: null,
    workOrderId: null,
    railAlertId: null,
    createdBy: 'Alex Moreau',
    createdMins: -12,
  });

  /* ---------- Rail telemetry (simulated) ---------- */
  const rand = mulberry32(42);
  const railUnits = [rr5501, rr5502, rr5507, rr5510, rr5514];
  const locations: Record<string, string> = {
    [rr5501.id]: 'CN Brampton Intermodal, ON',
    [rr5502.id]: 'In transit — Kingston Sub, ON',
    [rr5507.id]: 'CN Taschereau Yard, Montréal, QC',
    [rr5510.id]: 'In transit — Ruel Sub, ON',
    [rr5514.id]: 'CPKC Toronto Yard, ON',
  };
  const railReadings: RailReading[] = [];
  for (const u of railUnits) {
    const setpoint = u.id === rr5507.id ? -18 : 2;
    for (let h = 23; h >= 0; h--) {
      const progress = (23 - h) / 23; // 0 -> 1 over the last 24h
      let returnAir = setpoint + (rand() - 0.5) * 1.2;
      let fuel = 78 - progress * 10 + (rand() - 0.5);
      let battery = 13.1 + (rand() - 0.5) * 0.2;
      let mode: RailReading['mode'] = h % 8 === 4 ? 'defrost' : 'running';

      if (u.id === rr5502.id) {
        // Drifting warm over the last ~6 hours -> temperature deviation
        if (h < 6) returnAir = setpoint + (6 - h) * 0.9 + rand() * 0.3;
        if (h === 0) mode = 'alarm';
      }
      if (u.id === rr5510.id) {
        fuel = 34 - progress * 24 + (rand() - 0.5); // ends ~10%
      }
      if (u.id === rr5514.id) {
        battery = 12.6 - progress * 1.2 + (rand() - 0.5) * 0.1; // ends ~11.4V
      }
      railReadings.push({
        unitId: u.id,
        at: t(-h * 60),
        setpointC: setpoint,
        returnAirC: Math.round(returnAir * 10) / 10,
        fuelPct: Math.max(0, Math.round(fuel)),
        batteryV: Math.round(battery * 100) / 100,
        mode,
        location: locations[u.id],
      });
    }
  }

  const railAlerts: RailAlert[] = [
    {
      id: id(),
      unitId: rr5502.id,
      type: 'temp_deviation',
      severity: 'critical',
      message: 'Return air 7.1°C vs setpoint 2°C for 45+ min. Unit reporting alarm 0037 (high head pressure).',
      status: 'open',
      acknowledgedBy: null,
      workOrderId: null,
      incidentId: null,
      createdAt: t(-45),
      updatedAt: t(-45),
    },
    {
      id: id(),
      unitId: rr5510.id,
      type: 'low_fuel',
      severity: 'high',
      message: 'Fuel at 10% — approx. 9 h runtime remaining at current burn.',
      status: 'open',
      acknowledgedBy: null,
      workOrderId: null,
      incidentId: null,
      createdAt: t(-80),
      updatedAt: t(-80),
    },
    {
      id: id(),
      unitId: rr5514.id,
      type: 'low_battery',
      severity: 'medium',
      message: 'Battery trending down: 11.4 V (threshold 11.8 V).',
      status: 'acknowledged',
      acknowledgedBy: 'Alex Moreau',
      workOrderId: null,
      incidentId: null,
      createdAt: t(-5 * 60),
      updatedAt: t(-4 * 60),
    },
  ];

  /* ---------- Activity ---------- */
  const act = (
    app: ActivityItem['app'],
    entityType: ActivityItem['entityType'],
    entityId: string,
    unitId: string | null,
    message: string,
    actor: string,
    mins: number,
  ): ActivityItem => ({ id: id(), app, entityType, entityId, unitId, message, actor, at: t(mins) });

  const activity: ActivityItem[] = [
    act('shop', 'work_order', woBrakes.id, tr412.id, `${woBrakes.number} marked Completed — ready to invoice`, 'Luc Fortin', -60),
    act('otr', 'incident', incResolved.id, tr412.id, `${incResolved.number} resolved roadside`, 'Alex Moreau', -4 * 60),
    act('rail', 'rail_alert', railAlerts[2].id, rr5514.id, 'Low battery alert acknowledged on RR-5514', 'Alex Moreau', -4 * 60),
    act('otr', 'incident', incTowed.id, tr204.id, `${incTowed.number} converted to ${woIncoming.number} (tow-in)`, 'Alex Moreau', -88),
    act('rail', 'rail_alert', railAlerts[1].id, rr5510.id, 'Low fuel alert raised on RR-5510', 'System', -80),
    act('otr', 'incident', incEnRoute.id, tr307.id, `${pRiveSud.name} en route to ${incEnRoute.number}`, 'Alex Moreau', -55),
    act('rail', 'rail_alert', railAlerts[0].id, rr5502.id, 'Temperature deviation on RR-5502', 'System', -45),
    act('otr', 'incident', incNew.id, rf118.id, `${incNew.number} logged — reefer shutting down`, 'Alex Moreau', -12),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return {
    customers,
    units,
    providers,
    parts,
    incidents,
    incidentEvents,
    workOrders,
    railAlerts,
    railReadings,
    activity,
    counters: { incident: incSeq, work_order: woSeq },
  };
}
