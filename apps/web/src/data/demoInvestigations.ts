import type { CampusZone, PublicReportSummary } from '@findora/shared';

/**
 * Campus zone graph used by the web UI (zone pickers + adjacency map).
 *
 * Zone ids, names, short codes and walking-time edges mirror the backend
 * ContextDetective graph in apps/api/src/ai/contextAnalyzer.ts so that the
 * values submitted from the forms line up with what the API scores against.
 * `x`/`y` are layout coordinates inside the CampusZoneMap SVG viewBox
 * (x: 12–90, y: 16–84).
 */
export const CAMPUS_ZONES: CampusZone[] = [
  {
    id: 'eng-quad',
    name: 'Engineering Quad',
    shortCode: 'ENG',
    x: 24,
    y: 28,
    adjacentZones: [
      { zoneId: 'main-lib', walkMinutes: 6 },
      { zoneId: 'sci-commons', walkMinutes: 4 },
      { zoneId: 'student-union', walkMinutes: 7 },
    ],
  },
  {
    id: 'main-lib',
    name: 'Main Library',
    shortCode: 'LIB',
    x: 50,
    y: 26,
    adjacentZones: [
      { zoneId: 'eng-quad', walkMinutes: 6 },
      { zoneId: 'student-union', walkMinutes: 4 },
      { zoneId: 'arts-hall', walkMinutes: 5 },
    ],
  },
  {
    id: 'sci-commons',
    name: 'Science Commons',
    shortCode: 'SCI',
    x: 22,
    y: 58,
    adjacentZones: [
      { zoneId: 'eng-quad', walkMinutes: 4 },
      { zoneId: 'student-union', walkMinutes: 5 },
    ],
  },
  {
    id: 'student-union',
    name: 'Student Union',
    shortCode: 'UNI',
    x: 50,
    y: 52,
    adjacentZones: [
      { zoneId: 'main-lib', walkMinutes: 4 },
      { zoneId: 'eng-quad', walkMinutes: 7 },
      { zoneId: 'sci-commons', walkMinutes: 5 },
      { zoneId: 'north-rec', walkMinutes: 9 },
    ],
  },
  {
    id: 'arts-hall',
    name: 'Humanities & Arts',
    shortCode: 'ART',
    x: 78,
    y: 30,
    adjacentZones: [
      { zoneId: 'main-lib', walkMinutes: 5 },
      { zoneId: 'north-rec', walkMinutes: 8 },
    ],
  },
  {
    id: 'north-rec',
    name: 'North Athletic Center',
    shortCode: 'REC',
    x: 76,
    y: 70,
    adjacentZones: [
      { zoneId: 'student-union', walkMinutes: 9 },
      { zoneId: 'arts-hall', walkMinutes: 8 },
    ],
  },
];

/**
 * Synthetic demo report corpus used to seed the in-memory demo workspace.
 * Mirrors the backend demo seed fixtures (apps/api/src/db/seed.ts).
 */
export const DEMO_REPORTS: PublicReportSummary[] = [
  {
    id: 'RPT-L-419',
    reportType: 'lost',
    title: 'Sony WH-1000XM5 Matte Black Headphones',
    category: 'audio',
    description:
      'Left on an oak study table after CS-320 seminar. Matte black finish with a small cyan geometric compass decal on the outer left earcup.',
    color: 'Matte Black',
    brand: 'Sony',
    model: 'WH-1000XM5',
    distinguishingFeatures: ['Cyan compass decal on left earcup', 'Braided USB-C cable'],
    eventAt: '2026-12-08T14:15:00+05:30',
    campusZoneId: 'eng-quad',
    campusZoneName: 'Engineering Quad',
    locationRedacted: 'Engineering Quad — Study Commons (Exact room private)',
    status: 'verification_pending',
    images: [
      {
        id: 'IMG-L-419',
        url: '/demo-evidence/lost-headphones.jpg',
        alt: 'Matte black over-ear headphones with a cyan compass decal',
        dominantColors: ['#111827', '#1F2937', '#22D3EE'],
        qualityScore: 0.94,
        phash: 'demo-lost-headphones',
      },
    ],
    hasPrivateClues: true,
    isDemo: true,
    createdAt: '2026-12-08T14:32:00+05:30',
  },
  {
    id: 'RPT-F-901',
    reportType: 'found',
    title: 'Black Over-Ear Wireless Headphones',
    category: 'audio',
    description:
      'Found unattended on the 2nd floor silent reading desk near the east window. Matte black headphones with a tiny blue compass sticker.',
    color: 'Black',
    brand: null,
    model: null,
    distinguishingFeatures: ['Small blue compass sticker on earcup', 'Faint hinge scuff'],
    eventAt: '2026-12-08T15:10:00+05:30',
    campusZoneId: 'main-lib',
    campusZoneName: 'Main Library',
    locationRedacted: 'Main Library — 2F Reading Room',
    custodyStatus: 'Main Library Security Desk',
    handoverPreference: 'Main Library Ground Floor Security Counter',
    status: 'verification_pending',
    images: [
      {
        id: 'IMG-F-901',
        url: '/demo-evidence/found-headphones.jpg',
        alt: 'Black over-ear headphones found on a library reading desk',
        dominantColors: ['#0F172A', '#1E293B', '#38BDF8'],
        qualityScore: 0.91,
        phash: 'demo-found-headphones',
      },
    ],
    hasPrivateClues: false,
    isDemo: true,
    createdAt: '2026-12-08T15:24:00+05:30',
  },
  {
    id: 'RPT-F-902',
    reportType: 'found',
    title: 'Dark Gray Wireless Headset (No Case)',
    category: 'audio',
    description:
      'Picked up near locker bay B before afternoon intramurals. Plain dark gray earcups, no stickers visible, slightly worn ear pads.',
    color: 'Dark Gray',
    brand: 'Bose',
    model: 'QuietComfort',
    distinguishingFeatures: ['Worn ear cushions', 'No decals'],
    eventAt: '2026-12-08T13:05:00+05:30',
    campusZoneId: 'north-rec',
    campusZoneName: 'North Athletic Center',
    locationRedacted: 'North Athletic Center — Locker Hall',
    custodyStatus: 'Recreation Front Desk',
    handoverPreference: 'North Athletic Front Desk',
    status: 'active',
    images: [],
    hasPrivateClues: false,
    isDemo: true,
    createdAt: '2026-12-08T13:20:00+05:30',
  },
  {
    id: 'RPT-L-414',
    reportType: 'lost',
    title: 'Slate-Blue Insulated Bottle (Robotics Decal)',
    category: 'drinkware',
    description:
      '32oz matte slate-navy Hydro Flask left near the robotics lab bench. Has a white hexagon Campus Robotics Club sticker on the lower half.',
    color: 'Slate Blue',
    brand: 'Hydro Flask',
    model: '32oz Wide Mouth',
    distinguishingFeatures: ['White hexagon Robotics Club sticker'],
    eventAt: '2026-12-08T11:20:00+05:30',
    campusZoneId: 'eng-quad',
    campusZoneName: 'Engineering Quad',
    locationRedacted: 'Engineering Quad — Lower Atrium',
    status: 'investigating',
    images: [],
    hasPrivateClues: true,
    isDemo: true,
    createdAt: '2026-12-08T11:41:00+05:30',
  },
  {
    id: 'RPT-F-884',
    reportType: 'found',
    title: 'Navy Steel Bottle + Robotics Sticker',
    category: 'drinkware',
    description:
      'Found on bench outside Science Commons Cafe. Dark navy insulated bottle featuring a white geometric hexagon robotics club sticker.',
    color: 'Navy Blue',
    brand: 'Hydro Flask',
    model: null,
    distinguishingFeatures: ['White hexagon robotics sticker'],
    eventAt: '2026-12-08T12:05:00+05:30',
    campusZoneId: 'sci-commons',
    campusZoneName: 'Science Commons',
    locationRedacted: 'Science Commons — West Courtyard Bench',
    custodyStatus: 'With Finder (Verified Student)',
    handoverPreference: 'Student Union Info Booth',
    status: 'verification_pending',
    images: [
      {
        id: 'IMG-F-884',
        url: '/demo-evidence/found-backpack-bottle.svg',
        alt: 'Navy insulated bottle with a white hexagon robotics sticker',
        dominantColors: ['#1E3A8A', '#F8FAFC'],
        qualityScore: 0.82,
        phash: 'demo-found-bottle',
      },
    ],
    hasPrivateClues: false,
    isDemo: true,
    createdAt: '2026-12-08T12:18:00+05:30',
  },
  {
    id: 'RPT-F-903',
    reportType: 'found',
    title: 'Charcoal Felt 14" Laptop Sleeve',
    category: 'accessories',
    description:
      'Charcoal gray wool-felt laptop sleeve with a brass zipper pull and slight fraying on bottom corner seam.',
    color: 'Charcoal',
    brand: null,
    model: '14-inch sleeve',
    distinguishingFeatures: ['Brass zipper pull', 'Frayed corner seam'],
    eventAt: '2026-12-08T14:48:00+05:30',
    campusZoneId: 'main-lib',
    campusZoneName: 'Main Library',
    locationRedacted: 'Main Library — Help Desk',
    custodyStatus: 'Main Library Help Desk',
    handoverPreference: 'Main Library Help Desk',
    status: 'active',
    images: [
      {
        id: 'IMG-F-903',
        url: '/demo-evidence/found-laptop-sleeve.svg',
        alt: 'Charcoal felt laptop sleeve with a brass zipper pull',
        dominantColors: ['#374151', '#B45309'],
        qualityScore: 0.8,
        phash: 'demo-found-sleeve',
      },
    ],
    hasPrivateClues: false,
    isDemo: true,
    createdAt: '2026-12-08T15:02:00+05:30',
  },
];

export interface DemoLandingStat {
  label: string;
  value: string;
  note: string;
}

/** Stats strip on the landing page. Values describe the demo corpus/pipeline. */
export const DEMO_LANDING_STATS: DemoLandingStat[] = [
  { label: 'AI Detective Agents', value: '6', note: 'Orchestrated pipeline' },
  { label: 'Campus Zones Mapped', value: String(CAMPUS_ZONES.length), note: 'Walk-time graph' },
  { label: 'Top Match Index', value: '88/100', note: 'Demo fixture' },
  { label: 'Verification Attempts', value: '3 max', note: 'Lockout gate' },
];
