/* Seed data for machines, operators, inspections, and service schedules */

export const MACHINES = [
  { id: 'crane-2', name: 'Crane 2', type: 'Crane', aliases: ['crane do', 'crane 2', 'crane two'] },
  { id: 'jcb-5',   name: 'JCB 5',   type: 'JCB',   aliases: ['jcb paanch', 'jcb 5', 'jcb five'] },
  { id: 'truck-7', name: 'Truck 7', type: 'Truck', aliases: ['truck saat', 'truck 7', 'truck seven'] },
];

export const OPERATORS = [
  { id: 'op-1', name: 'Ramesh Kumar',  defaultMachine: 'crane-2' },
  { id: 'op-2', name: 'Suresh Reddy',  defaultMachine: 'jcb-5' },
  { id: 'op-3', name: 'Murugan S.',    defaultMachine: 'truck-7' },
];

/* Eight standard inspection items */
export const INSPECTION_ITEMS = [
  'brakes',
  'tyres',
  'hydraulic_oil',
  'engine_oil',
  'boom_arm',
  'lights',
  'horn',
  'safety_equipment',
];

/* Seeded past inspections for the supervisor dashboard */
export const PAST_INSPECTIONS = [
  {
    id: 'insp-1',
    machineId: 'crane-2',
    operator: 'Ramesh Kumar',
    timestamp: '2026-11-27T06:30:00+05:30',
    items: [
      { item: 'brakes',           status: 'OK',       phrase: 'brake theek hai',           note: '' },
      { item: 'tyres',            status: 'OK',       phrase: 'tyre sahi hai',             note: '' },
      { item: 'hydraulic_oil',    status: 'OK',       phrase: 'hydraulic oil theek',       note: '' },
      { item: 'engine_oil',       status: 'OK',       phrase: 'engine oil level sahi',     note: '' },
      { item: 'boom_arm',         status: 'OK',       phrase: 'boom theek hai',            note: '' },
      { item: 'lights',           status: 'OK',       phrase: 'lights chal rahi hain',     note: '' },
      { item: 'horn',             status: 'OK',       phrase: 'horn baj raha hai',         note: '' },
      { item: 'safety_equipment', status: 'OK',       phrase: 'safety belt laga hai',      note: '' },
    ],
  },
  {
    id: 'insp-2',
    machineId: 'jcb-5',
    operator: 'Suresh Reddy',
    timestamp: '2026-11-27T06:15:00+05:30',
    items: [
      { item: 'brakes',           status: 'Warning',  phrase: 'brake thoda weak',          note: 'Needs adjustment' },
      { item: 'tyres',            status: 'OK',       phrase: 'tayar theek',               note: '' },
      { item: 'hydraulic_oil',    status: 'Critical', phrase: 'hydraulic oil leak ho raha', note: 'Visible leak on left side' },
      { item: 'engine_oil',       status: 'OK',       phrase: 'engine oil sahi',           note: '' },
      { item: 'boom_arm',         status: 'OK',       phrase: 'arm theek hai',             note: '' },
      { item: 'lights',           status: 'OK',       phrase: 'lights ok',                 note: '' },
      { item: 'horn',             status: 'OK',       phrase: 'horn ok',                   note: '' },
      { item: 'safety_equipment', status: 'OK',       phrase: 'sab equipment hai',         note: '' },
    ],
  },
];

/* Seeded fault log for the supervisor dashboard */
export const FAULTS = [
  {
    id: 'fault-1',
    machineId: 'jcb-5',
    operator: 'Suresh Reddy',
    issue: 'Hydraulic Oil: leak',
    phrase: 'hydraulic oil leak ho raha hai',
    summary: 'Hydraulic Oil: "hydraulic oil leak ho raha hai" — safety-critical fault (Critical)',
    severity: 'Critical',
    time: '2026-11-27T06:15:00+05:30',
    status: 'Open',
  },
  {
    id: 'fault-2',
    machineId: 'jcb-5',
    operator: 'Suresh Reddy',
    issue: 'Brakes: weak',
    phrase: 'brake thoda weak lag raha hai',
    summary: 'Brakes: "brake thoda weak lag raha hai" — safety-critical fault (Warning)',
    severity: 'Warning',
    time: '2026-11-27T06:15:00+05:30',
    status: 'Open',
  },
  {
    id: 'fault-3',
    machineId: 'crane-2',
    operator: 'Ramesh Kumar',
    issue: 'Boom / Arm: noise',
    phrase: 'boom mein awaaz aa rahi hai',
    summary: 'Boom / Arm: "boom mein awaaz aa rahi hai" — needs attention (Warning)',
    severity: 'Warning',
    time: '2026-11-26T14:30:00+05:30',
    status: 'Acknowledged',
  },
];

/* Service schedule data */
export const SERVICE_SCHEDULE = {
  'crane-2': { nextService: '2026-12-09', daysLeft: 12 },
  'jcb-5':   { nextService: '2026-12-04', daysLeft: 7 },
  'truck-7': { nextService: '2026-12-20', daysLeft: 23 },
};
