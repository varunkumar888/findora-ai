import { Jimp } from 'jimp';

export interface ExtractedVisualFeatures {
  supported: boolean;
  dhashHex: string;
  hsvHistogram: number[]; // 16-bin normalized histogram (12 hue + 4 achromatic lightness)
  dominantColors: string[];
  edgeDensity: number;
  brightnessMean: number;
  qualityScore: number;
  notes: string;
}

export interface VisualComparisonResult {
  visualScore: number | null;
  dhashSimilarity: number | null;
  dhashDistance: number | null;
  histogramSimilarity: number | null;
  sharedDominantAccent: boolean;
  qualityAdjustmentNote: string;
  limitations: string;
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  return { h: h * 360, s, v };
}

function computeDHash(gray9x8: number[][]): string {
  let bits = '';
  for (let y = 0; y < 8; y++) {
    const row = gray9x8[y]!;
    for (let x = 0; x < 8; x++) {
      bits += row[x]! > row[x + 1]! ? '1' : '0';
    }
  }
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

export function hammingDistanceHex(hexA: string, hexB: string): number {
  if (hexA.length !== 16 || hexB.length !== 16) return 64;
  let dist = 0;
  for (let i = 0; i < 16; i++) {
    const xor = parseInt(hexA[i]!, 16) ^ parseInt(hexB[i]!, 16);
    dist += xor.toString(2).replace(/0/g, '').length;
  }
  return dist;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function extractVisualFeatures(
  buffer: Buffer,
  mimeType: string,
): Promise<ExtractedVisualFeatures> {
  if (mimeType === 'image/webp') {
    return {
      supported: false,
      dhashHex: '0000000000000000',
      hsvHistogram: new Array(16).fill(0),
      dominantColors: [],
      edgeDensity: 0,
      brightnessMean: 0,
      qualityScore: 0,
      notes: 'WebP pixel decoding unsupported in deterministic Jimp baseline; visual modality marked missing.',
    };
  }

  const image = await Jimp.read(buffer);
  const origW = image.bitmap.width;
  const origH = image.bitmap.height;

  // 1. 9x8 grayscale for 64-bit dHash
  const small = image.clone().resize({ w: 9, h: 8 }).greyscale();
  const gray9x8: number[][] = [];
  for (let y = 0; y < 8; y++) {
    const row: number[] = [];
    for (let x = 0; x < 9; x++) {
      const idx = (y * 9 + x) * 4;
      row.push(small.bitmap.data[idx] ?? 0);
    }
    gray9x8.push(row);
  }
  const dhashHex = computeDHash(gray9x8);

  // 2. 48x48 color sample for HSV histogram, dominant palette, brightness & edge density
  const sample = image.clone().resize({ w: 48, h: 48 });
  const hist = new Array<number>(16).fill(0);
  const colorBuckets = new Map<string, { count: number; rSum: number; gSum: number; bSum: number }>();

  let brightnessSum = 0;
  let edgeSum = 0;
  const totalPixels = 48 * 48;

  for (let y = 0; y < 48; y++) {
    for (let x = 0; x < 48; x++) {
      const idx = (y * 48 + x) * 4;
      const r = sample.bitmap.data[idx] ?? 0;
      const g = sample.bitmap.data[idx + 1] ?? 0;
      const b = sample.bitmap.data[idx + 2] ?? 0;
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      brightnessSum += lum;

      if (x < 47 && y < 47) {
        const rightIdx = (y * 48 + (x + 1)) * 4;
        const downIdx = ((y + 1) * 48 + x) * 4;
        const lumR =
          (0.299 * (sample.bitmap.data[rightIdx] ?? 0) +
            0.587 * (sample.bitmap.data[rightIdx + 1] ?? 0) +
            0.114 * (sample.bitmap.data[rightIdx + 2] ?? 0)) /
          255;
        const lumD =
          (0.299 * (sample.bitmap.data[downIdx] ?? 0) +
            0.587 * (sample.bitmap.data[downIdx + 1] ?? 0) +
            0.114 * (sample.bitmap.data[downIdx + 2] ?? 0)) /
          255;
        edgeSum += Math.abs(lum - lumR) + Math.abs(lum - lumD);
      }

      const { h, s, v } = rgbToHsv(r, g, b);
      if (s < 0.18 || v < 0.15) {
        // 4 achromatic lightness bins (12..15)
        const lBin = Math.min(3, Math.floor(v * 4));
        hist[12 + lBin] = (hist[12 + lBin] ?? 0) + 1;
      } else {
        // 12 hue bins (0..11)
        const hBin = Math.min(11, Math.floor(h / 30));
        hist[hBin] = (hist[hBin] ?? 0) + 1;
      }

      // Quantized 32-step color bucket for dominant hex extraction
      const key = `${Math.floor(r / 32)}-${Math.floor(g / 32)}-${Math.floor(b / 32)}`;
      const bucket = colorBuckets.get(key) ?? { count: 0, rSum: 0, gSum: 0, bSum: 0 };
      bucket.count += 1;
      bucket.rSum += r;
      bucket.gSum += g;
      bucket.bSum += b;
      colorBuckets.set(key, bucket);
    }
  }

  const normalizedHist = hist.map((c) => Number((c / totalPixels).toFixed(4)));
  const dominantColors = Array.from(colorBuckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((b) => rgbToHex(b.rSum / b.count, b.gSum / b.count, b.bSum / b.count));

  const brightnessMean = Number((brightnessSum / totalPixels).toFixed(3));
  const edgeDensity = Number(Math.min(1, edgeSum / totalPixels / 0.35).toFixed(3));

  const resolutionFactor = Math.min(1, Math.min(origW, origH) / 320);
  const exposurePenalty =
    brightnessMean < 0.14 || brightnessMean > 0.9 ? 0.72 : 1.0;
  const sharpnessFactor = Math.min(1, 0.45 + edgeDensity * 0.65);
  const qualityScore = Number(
    Math.max(0.25, Math.min(0.99, resolutionFactor * exposurePenalty * sharpnessFactor)).toFixed(2),
  );

  return {
    supported: true,
    dhashHex,
    hsvHistogram: normalizedHist,
    dominantColors,
    edgeDensity,
    brightnessMean,
    qualityScore,
    notes:
      qualityScore < 0.55
        ? 'Low resolution, dim exposure, or soft focus detected; visual confidence damped.'
        : 'Clear visual signal extracted via deterministic pixel analysis.',
  };
}

export function compareVisualFeatures(
  lost: ExtractedVisualFeatures | null,
  found: ExtractedVisualFeatures | null,
): VisualComparisonResult {
  if (!lost || !found || !lost.supported || !found.supported) {
    return {
      visualScore: null,
      dhashSimilarity: null,
      dhashDistance: null,
      histogramSimilarity: null,
      sharedDominantAccent: false,
      qualityAdjustmentNote: 'One or both reports lack a decoded photograph; visual weight redistributed.',
      limitations: 'Deterministic perceptual hashing cannot compare absent or unsupported WebP images.',
    };
  }

  const dist = hammingDistanceHex(lost.dhashHex, found.dhashHex);
  const dhashSimilarity = Number((1 - dist / 64).toFixed(3));
  const histSim = Number(cosineSimilarity(lost.hsvHistogram, found.hsvHistogram).toFixed(3));

  // Check if achromatic/chromatic accent profiles share non-trivial chromatic hue bins
  let sharedChromaticAccent = false;
  for (let i = 0; i < 12; i++) {
    if ((lost.hsvHistogram[i] ?? 0) >= 0.03 && (found.hsvHistogram[i] ?? 0) >= 0.03) {
      sharedChromaticAccent = true;
      break;
    }
  }

  // Blend perceptual structure (45%) + HSV color distribution (55%) so different camera angles
  // of the same item still score well via color/accent distribution
  const rawScore = (0.45 * dhashSimilarity + 0.55 * histSim) * 100;
  const minQuality = Math.min(lost.qualityScore, found.qualityScore);
  const qualityScale = minQuality < 0.5 ? 0.88 : 1.0;
  const accentBonus = sharedChromaticAccent ? 4 : 0;
  const visualScore = Math.max(0, Math.min(100, Math.round(rawScore * qualityScale + accentBonus)));

  return {
    visualScore,
    dhashSimilarity,
    dhashDistance: dist,
    histogramSimilarity: histSim,
    sharedDominantAccent: sharedChromaticAccent,
    qualityAdjustmentNote:
      minQuality < 0.5
        ? `Low image quality (${minQuality}) damped visual certainty by 12%.`
        : `Image quality adequate (lost ${lost.qualityScore}, found ${found.qualityScore}).`,
    limitations:
      'dHash + HSV histogram captures color palette and coarse framing; extreme viewpoint rotation or heavy background clutter can lower structural dHash similarity.',
  };
}
