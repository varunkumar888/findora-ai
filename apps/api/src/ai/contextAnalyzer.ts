import type { ItemCategory } from '@findora/shared';

export interface CampusZoneNode {
  id: string;
  name: string;
  shortCode: string;
  adjacent: Array<{ zoneId: string; walkMinutes: number }>;
}

export const CAMPUS_ZONE_GRAPH: CampusZoneNode[] = [
  {
    id: 'eng-quad',
    name: 'Engineering Quad',
    shortCode: 'ENG',
    adjacent: [
      { zoneId: 'main-lib', walkMinutes: 6 },
      { zoneId: 'sci-commons', walkMinutes: 4 },
      { zoneId: 'student-union', walkMinutes: 7 },
    ],
  },
  {
    id: 'main-lib',
    name: 'Main Library',
    shortCode: 'LIB',
    adjacent: [
      { zoneId: 'eng-quad', walkMinutes: 6 },
      { zoneId: 'student-union', walkMinutes: 4 },
      { zoneId: 'arts-hall', walkMinutes: 5 },
    ],
  },
  {
    id: 'sci-commons',
    name: 'Science Commons',
    shortCode: 'SCI',
    adjacent: [
      { zoneId: 'eng-quad', walkMinutes: 4 },
      { zoneId: 'student-union', walkMinutes: 5 },
    ],
  },
  {
    id: 'student-union',
    name: 'Student Union',
    shortCode: 'UNI',
    adjacent: [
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
    adjacent: [
      { zoneId: 'main-lib', walkMinutes: 5 },
      { zoneId: 'north-rec', walkMinutes: 8 },
    ],
  },
  {
    id: 'north-rec',
    name: 'North Athletic Center',
    shortCode: 'REC',
    adjacent: [
      { zoneId: 'student-union', walkMinutes: 9 },
      { zoneId: 'arts-hall', walkMinutes: 8 },
    ],
  },
];

const ADJACENT_CATEGORIES: Record<ItemCategory, ItemCategory[]> = {
  audio: ['electronics', 'accessories'],
  electronics: ['audio', 'accessories'],
  accessories: ['electronics', 'audio', 'bags'],
  bags: ['accessories', 'apparel'],
  drinkware: ['other'],
  keys_cards: ['accessories', 'other'],
  books_notes: ['other'],
  apparel: ['bags', 'other'],
  other: ['accessories', 'books_notes', 'drinkware', 'apparel'],
};

export function shortestWalkMinutes(zoneA: string, zoneB: string): number | null {
  if (zoneA === zoneB) return 0;
  const graph = new Map(CAMPUS_ZONE_GRAPH.map((z) => [z.id, z]));
  if (!graph.has(zoneA) || !graph.has(zoneB)) return null;

  const dist = new Map<string, number>([[zoneA, 0]]);
  const queue: string[] = [zoneA];

  while (queue.length > 0) {
    queue.sort((a, b) => (dist.get(a) ?? Infinity) - (dist.get(b) ?? Infinity));
    const curr = queue.shift()!;
    if (curr === zoneB) return dist.get(curr) ?? null;

    const node = graph.get(curr);
    if (!node) continue;

    for (const edge of node.adjacent) {
      const nextDist = (dist.get(curr) ?? 0) + edge.walkMinutes;
      if (nextDist < (dist.get(edge.zoneId) ?? Infinity)) {
        dist.set(edge.zoneId, nextDist);
        queue.push(edge.zoneId);
      }
    }
  }
  return null;
}

export interface ContextComparisonResult {
  categoryScore: number;
  categoryCompatible: boolean;
  locationScore: number | null;
  walkMinutes: number | null;
  timeScore: number | null;
  deltaMinutes: number | null;
  supportingContext: string[];
  conflictingContext: string[];
  missingContext: string[];
}

export function compareContextSignals(params: {
  lostCategory: ItemCategory;
  foundCategory: ItemCategory;
  lostZoneId: string;
  foundZoneId: string;
  lostEventAt: string;
  foundEventAt: string;
}): ContextComparisonResult {
  const supportingContext: string[] = [];
  const conflictingContext: string[] = [];
  const missingContext: string[] = [];

  // 1. Category compatibility
  let categoryScore: number;
  let categoryCompatible: boolean;
  if (params.lostCategory === params.foundCategory) {
    categoryScore = 100;
    categoryCompatible = true;
    supportingContext.push(`Exact category match (${params.lostCategory})`);
  } else if (ADJACENT_CATEGORIES[params.lostCategory]?.includes(params.foundCategory)) {
    categoryScore = 55;
    categoryCompatible = true;
    supportingContext.push(
      `Adjacent category overlap (${params.lostCategory} ↔ ${params.foundCategory})`,
    );
  } else {
    categoryScore = 0;
    categoryCompatible = false;
    conflictingContext.push(
      `Incompatible categories (${params.lostCategory} vs ${params.foundCategory})`,
    );
  }

  // 2. Campus spatial proximity
  const walkMinutes = shortestWalkMinutes(params.lostZoneId, params.foundZoneId);
  let locationScore: number | null = null;
  if (walkMinutes === null) {
    missingContext.push('Campus zone edge unavailable for location pair');
  } else if (walkMinutes === 0) {
    locationScore = 100;
    supportingContext.push(`Same campus zone (${params.lostZoneId})`);
  } else if (walkMinutes <= 6) {
    locationScore = 88;
    supportingContext.push(`Nearby campus zones (${walkMinutes} min walk via Campus Zone Graph)`);
  } else if (walkMinutes <= 10) {
    locationScore = 66;
    supportingContext.push(`Reachable campus zones (${walkMinutes} min walk)`);
  } else {
    locationScore = 36;
    conflictingContext.push(`Distant campus zones (${walkMinutes} min walk across campus)`);
  }

  // 3. Temporal compatibility
  const lostMs = Date.parse(params.lostEventAt);
  const foundMs = Date.parse(params.foundEventAt);
  let timeScore: number | null = null;
  let deltaMinutes: number | null = null;

  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) {
    missingContext.push('Timestamp could not be parsed cleanly');
  } else {
    deltaMinutes = Math.round((foundMs - lostMs) / 60000);
    if (deltaMinutes < -60) {
      // Found more than 1 hour BEFORE owner reports losing it -> chronological conflict
      timeScore = 8;
      conflictingContext.push(
        `Chronological inversion: found ${Math.abs(deltaMinutes)} min BEFORE reported loss`,
      );
    } else if (deltaMinutes < 0) {
      // Minor clock/memory tolerance (-60m..0m)
      timeScore = 62;
      supportingContext.push(
        `Near-simultaneous window (${Math.abs(deltaMinutes)} min estimate tolerance)`,
      );
    } else if (deltaMinutes <= 180) {
      timeScore = 95;
      supportingContext.push(`Found ${deltaMinutes} min after reported loss`);
    } else if (deltaMinutes <= 1440) {
      timeScore = 78;
      supportingContext.push(`Found ${Math.round(deltaMinutes / 60)}h after reported loss`);
    } else if (deltaMinutes <= 4320) {
      timeScore = 54;
      supportingContext.push(`Found ${Math.round(deltaMinutes / 1440)}d after reported loss`);
    } else {
      timeScore = 28;
      conflictingContext.push(`Long gap (${Math.round(deltaMinutes / 1440)} days between events)`);
    }
  }

  return {
    categoryScore,
    categoryCompatible,
    locationScore,
    walkMinutes,
    timeScore,
    deltaMinutes,
    supportingContext,
    conflictingContext,
    missingContext,
  };
}
