export interface ExtractedTextFeatures {
  sanitizedText: string;
  extractedAttributes: {
    colorGroup: string | null;
    brand: string | null;
    material: string | null;
    itemType: string | null;
    distinctiveMarks: string[];
  };
  distinctiveTokens: string[];
  tfidfVector: Record<string, number>;
  injectionFlags: string[];
}

export interface DescriptionComparisonResult {
  descriptionScore: number;
  attributeScore: number;
  matchingAttributes: string[];
  conflictingAttributes: string[];
  missingAttributes: string[];
  distinctiveMatches: string[];
  limitations: string;
}

const KNOWN_BRANDS = [
  'sony',
  'apple',
  'bose',
  'dell',
  'lenovo',
  'hp',
  'asus',
  'samsung',
  'hydro flask',
  'hydroflask',
  'yeti',
  'nalgene',
  'anker',
  'logitech',
  'nike',
  'patagonia',
  'north face',
  'herschel',
  'fjallraven',
  'jbl',
  'beats',
  'sennheiser',
  'casio',
  'texas instruments',
];

const COLOR_SYNONYMS: Record<string, string> = {
  black: 'black',
  'matte black': 'black',
  obsidian: 'black',
  jet: 'black',
  charcoal: 'gray',
  gray: 'gray',
  grey: 'gray',
  slate: 'blue_gray',
  navy: 'blue',
  blue: 'blue',
  cyan: 'cyan',
  teal: 'cyan',
  silver: 'silver',
  aluminum: 'silver',
  white: 'white',
  red: 'red',
  crimson: 'red',
  green: 'green',
  olive: 'green',
  brown: 'brown',
  tan: 'brown',
  gold: 'gold',
  brass: 'gold',
};

const DISTINCTIVE_KEYWORDS = new Set([
  'compass',
  'hexagon',
  'robotics',
  'sticker',
  'decal',
  'scuff',
  'frayed',
  'scratch',
  'engraving',
  'engraved',
  'monogram',
  'braided',
  'brass',
  'keychain',
  'lanyard',
  'pouch',
  'patch',
  'zipper',
  'hinge',
  'dbrand',
  'cracked',
  'dent',
  'initials',
  'star',
  'stripe',
]);

const MATERIALS = ['leather', 'felt', 'aluminum', 'stainless', 'steel', 'canvas', 'cotton', 'matte', 'plastic', 'nylon'];

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'near',
  'left',
  'found',
  'lost',
  'item',
  'campus',
  'this',
  'that',
  'from',
  'have',
  'has',
  'was',
  'were',
  'are',
  'but',
  'not',
  'only',
  'table',
  'desk',
  'bench',
  'room',
  'floor',
  'building',
]);

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /system\s+prompt/i,
  /reveal\s+(private|secret)\s+clue/i,
  /mark\s+(match\s+)?score\s+100/i,
  /bypass\s+verification/i,
];

export function sanitizeUntrustedText(raw: string): { sanitized: string; flags: string[] } {
  const flags: string[] = [];
  for (const pat of INJECTION_PATTERNS) {
    if (pat.test(raw)) {
      flags.push(`Matched directive pattern: ${pat.source}`);
    }
  }
  const sanitized = Array.from(raw)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code < 32 || code === 127 ? ' ' : ch;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return { sanitized, flags };
}

function normalizeColorGroup(rawColor: string | null | undefined, text: string): string | null {
  const combined = `${rawColor ?? ''} ${text}`.toLowerCase();
  for (const [term, canonical] of Object.entries(COLOR_SYNONYMS)) {
    if (combined.includes(term)) return canonical;
  }
  return rawColor ? rawColor.trim().toLowerCase() : null;
}

function detectBrand(brandInput: string | null | undefined, text: string): string | null {
  if (brandInput && brandInput.trim()) return brandInput.trim().toLowerCase();
  const lower = text.toLowerCase();
  for (const b of KNOWN_BRANDS) {
    if (lower.includes(b)) return b;
  }
  return null;
}

export function extractTextFeatures(params: {
  title: string;
  description: string;
  color?: string | null;
  brand?: string | null;
  model?: string | null;
  distinguishingFeatures?: string[];
}): ExtractedTextFeatures {
  const rawCombined = [
    params.title,
    params.description,
    params.color ?? '',
    params.brand ?? '',
    params.model ?? '',
    ...(params.distinguishingFeatures ?? []),
  ]
    .filter(Boolean)
    .join(' ');

  const { sanitized, flags } = sanitizeUntrustedText(rawCombined);
  const lower = sanitized.toLowerCase();

  const words = lower
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

  const distinctiveTokens = Array.from(
    new Set(words.filter((w) => DISTINCTIVE_KEYWORDS.has(w))),
  );

  const tfidfVector: Record<string, number> = {};
  for (const word of words) {
    const weight = DISTINCTIVE_KEYWORDS.has(word) ? 2.2 : 1.0;
    tfidfVector[word] = (tfidfVector[word] ?? 0) + weight;

    // Add character 3-grams for morphological tolerance (e.g. sticker/stickers, headphone/headphones)
    if (word.length >= 4) {
      for (let i = 0; i <= word.length - 3; i++) {
        const tri = `~${word.slice(i, i + 3)}`;
        tfidfVector[tri] = (tfidfVector[tri] ?? 0) + 0.35;
      }
    }
  }

  // Normalize L2 length
  const norm = Math.sqrt(
    Object.values(tfidfVector).reduce((acc, v) => acc + v * v, 0),
  );
  if (norm > 0) {
    for (const k of Object.keys(tfidfVector)) {
      tfidfVector[k] = Number((tfidfVector[k]! / norm).toFixed(4));
    }
  }

  const material = MATERIALS.find((m) => lower.includes(m)) ?? null;
  const brand = detectBrand(params.brand, lower);
  const colorGroup = normalizeColorGroup(params.color, lower);

  const itemTypeMatches = [
    'headphones',
    'headset',
    'earbuds',
    'laptop',
    'macbook',
    'bottle',
    'flask',
    'sleeve',
    'backpack',
    'wallet',
    'keys',
    'hoodie',
    'charger',
  ].find((t) => lower.includes(t)) ?? null;

  return {
    sanitizedText: sanitized,
    extractedAttributes: {
      colorGroup,
      brand,
      material,
      itemType: itemTypeMatches,
      distinctiveMarks: distinctiveTokens,
    },
    distinctiveTokens,
    tfidfVector,
    injectionFlags: flags,
  };
}

function sparseCosine(a: Record<string, number>, b: Record<string, number>): number {
  let dot = 0;
  for (const [k, v] of Object.entries(a)) {
    if (b[k] !== undefined) {
      dot += v * b[k]!;
    }
  }
  return Math.max(0, Math.min(1, dot));
}

export function compareTextFeatures(
  lost: ExtractedTextFeatures,
  found: ExtractedTextFeatures,
): DescriptionComparisonResult {
  const lexicalCosine = sparseCosine(lost.tfidfVector, found.tfidfVector);
  const lostDistinct = new Set(lost.distinctiveTokens);
  const foundDistinct = new Set(found.distinctiveTokens);
  const distinctiveMatches = Array.from(lostDistinct).filter((t) => foundDistinct.has(t));

  const distinctiveBoost =
    distinctiveMatches.length > 0
      ? Math.min(24, distinctiveMatches.length * 10)
      : 0;

  const descriptionScore = Math.max(
    0,
    Math.min(100, Math.round(lexicalCosine * 88 + distinctiveBoost)),
  );

  // Attribute comparison
  const matchingAttributes: string[] = [];
  const conflictingAttributes: string[] = [];
  const missingAttributes: string[] = [];

  let attrPoints = 0;
  let attrMax = 0;

  // 1. Color
  const cA = lost.extractedAttributes.colorGroup;
  const cB = found.extractedAttributes.colorGroup;
  if (cA && cB) {
    attrMax += 35;
    const compatible =
      cA === cB ||
      (cA === 'black' && cB === 'gray') ||
      (cA === 'gray' && cB === 'black') ||
      (cA === 'blue_gray' && (cB === 'blue' || cB === 'gray')) ||
      (cB === 'blue_gray' && (cA === 'blue' || cA === 'gray'));
    if (compatible) {
      attrPoints += cA === cB ? 35 : 26;
      matchingAttributes.push(`Color alignment (${cA} ≈ ${cB})`);
    } else {
      conflictingAttributes.push(`Color mismatch (${cA} vs ${cB})`);
    }
  } else {
    missingAttributes.push('Color attribute incomplete on one report');
  }

  // 2. Brand
  const bA = lost.extractedAttributes.brand;
  const bB = found.extractedAttributes.brand;
  if (bA && bB) {
    attrMax += 40;
    if (bA === bB) {
      attrPoints += 40;
      matchingAttributes.push(`Exact brand match (${bA})`);
    } else {
      conflictingAttributes.push(`Brand contradiction (${bA} vs ${bB})`);
    }
  } else if (bA || bB) {
    missingAttributes.push(`Brand specified on one report only (${bA ?? bB})`);
  } else {
    missingAttributes.push('Brand unspecified on both reports');
  }

  // 3. Material & Distinctive Marks
  const mA = lost.extractedAttributes.material;
  const mB = found.extractedAttributes.material;
  if (mA && mB) {
    attrMax += 25;
    if (mA === mB) {
      attrPoints += 25;
      matchingAttributes.push(`Material match (${mA})`);
    } else {
      conflictingAttributes.push(`Material difference (${mA} vs ${mB})`);
    }
  }

  if (distinctiveMatches.length > 0) {
    attrMax += 30;
    attrPoints += Math.min(30, distinctiveMatches.length * 15);
    matchingAttributes.push(`Distinctive marks: ${distinctiveMatches.join(', ')}`);
  }

  const attributeScore = attrMax > 0 ? Math.round((attrPoints / attrMax) * 100) : 50;

  return {
    descriptionScore,
    attributeScore,
    matchingAttributes,
    conflictingAttributes,
    missingAttributes,
    distinctiveMatches,
    limitations:
      'Deterministic lexical-distributional baseline (TF-IDF + character 3-grams + attribute lexicons); does not capture deep paraphrase without an external embedding model.',
  };
}
