import {
  DEFAULT_MATCHING_WEIGHTS,
  type FoundItem,
  type ItemCategory,
  type LostItem,
  type MatchScoreBreakdown,
  type MatchingWeights,
} from '../types/domain';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'from', 'is', 'was', 'were', 'it', 'its', 'my', 'i', 'near',
  'around', 'left', 'found', 'lost', 'item', 'inside', 'outside', 'has', 'have',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

export function lexicalSimilarity(textA: string, textB: string): number {
  const tokensA = new Set(tokenize(textA));
  const tokensB = new Set(tokenize(textB));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  // Dice coefficient gives a smooth 0..1 similarity for short item descriptions
  return (2 * intersection) / (tokensA.size + tokensB.size);
}

const RELATED_CATEGORIES: Record<ItemCategory, readonly ItemCategory[]> = {
  Electronics: ['Accessories'],
  'ID Cards': ['Wallets', 'Accessories'],
  Wallets: ['ID Cards', 'Bags'],
  Books: ['Bags', 'Other'],
  Bags: ['Wallets', 'Books', 'Clothing'],
  Clothing: ['Accessories', 'Bags'],
  Accessories: ['Electronics', 'Clothing', 'Keys'],
  Keys: ['Accessories'],
  Other: [],
};

export function computeCategoryScore(catA: ItemCategory, catB: ItemCategory): number {
  if (catA === catB) return 100;
  if (RELATED_CATEGORIES[catA]?.includes(catB)) return 45;
  return 0;
}

const COLOR_ALIASES: Record<string, string> = {
  navy: 'blue',
  cobalt: 'blue',
  azure: 'blue',
  charcoal: 'black',
  obsidian: 'black',
  midnight: 'black',
  graphite: 'gray',
  grey: 'gray',
  silver: 'gray',
  slate: 'gray',
  ivory: 'white',
  cream: 'white',
  beige: 'tan',
  camel: 'brown',
  espresso: 'brown',
  crimson: 'red',
  burgundy: 'red',
  maroon: 'red',
};

function normalizeColor(c: string): string {
  const lower = c.trim().toLowerCase();
  for (const [alias, canonical] of Object.entries(COLOR_ALIASES)) {
    if (lower.includes(alias)) return canonical;
  }
  return lower;
}

export function computeBrandColorScore(
  brandA: string,
  colorA: string,
  brandB: string,
  colorB: string,
): number {
  const bA = brandA.trim().toLowerCase();
  const bB = brandB.trim().toLowerCase();
  const cA = normalizeColor(colorA);
  const cB = normalizeColor(colorB);

  let brandPart = 50; // Neutral if unknown
  if (bA && bB && bA !== 'unknown' && bB !== 'unknown') {
    if (bA === bB || bA.includes(bB) || bB.includes(bA)) {
      brandPart = 100;
    } else {
      brandPart = 0;
    }
  }

  let colorPart = 50;
  if (cA && cB) {
    if (cA === cB || cA.includes(cB) || cB.includes(cA)) {
      colorPart = 100;
    } else {
      colorPart = 0;
    }
  }

  return Math.round(brandPart * 0.5 + colorPart * 0.5);
}

const CAMPUS_ZONES: Record<string, string[]> = {
  library: ['library', 'study', 'reading', 'floor', 'stacks', 'main lib', 'science library'],
  student_union: ['union', 'cafeteria', 'dining', 'atrium', 'lounge', 'food court', 'commons'],
  engineering: ['engineering', 'cs', 'computer', 'lab', 'hall', 'robotics', 'maker'],
  athletics: ['gym', 'recreation', 'rec', 'stadium', 'pool', 'fitness', 'locker'],
  transit: ['bus', 'shuttle', 'parking', 'station', 'bike', 'plaza', 'gate'],
};

function detectZone(location: string): string | null {
  const lower = location.toLowerCase();
  for (const [zone, keywords] of Object.entries(CAMPUS_ZONES)) {
    if (keywords.some((k) => lower.includes(k))) return zone;
  }
  return null;
}

export function computeLocationScore(locA: string, locB: string): number {
  const a = locA.trim().toLowerCase();
  const b = locB.trim().toLowerCase();
  if (!a || !b) return 20;
  if (a === b) return 100;
  if (a.includes(b) || b.includes(a)) return 90;

  const lex = lexicalSimilarity(a, b);
  const zoneA = detectZone(a);
  const zoneB = detectZone(b);
  if (zoneA && zoneB && zoneA === zoneB) {
    return Math.round(Math.max(72, lex * 100));
  }
  return Math.round(lex * 80);
}

export function computeDatetimeScore(lostIso: string, foundIso: string): number {
  const lostMs = Date.parse(lostIso);
  const foundMs = Date.parse(foundIso);
  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) return 40;

  const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);
  // If found more than 12 hours BEFORE it was reportedly lost, unlikely match
  if (diffHours < -12) return 10;
  const absHours = Math.abs(diffHours);
  if (absHours <= 6) return 100;
  if (absHours <= 24) return 85;
  if (absHours <= 72) return 68;
  if (absHours <= 168) return 45;
  if (absHours <= 720) return 25;
  return 10;
}

export function normalizeWeights(weights: MatchingWeights): MatchingWeights {
  const sum =
    weights.imageWeight +
    weights.descriptionWeight +
    weights.categoryWeight +
    weights.locationWeight +
    weights.datetimeWeight +
    weights.brandColorWeight;
  if (sum <= 0) return { ...DEFAULT_MATCHING_WEIGHTS };
  return {
    imageWeight: (weights.imageWeight / sum) * 100,
    descriptionWeight: (weights.descriptionWeight / sum) * 100,
    categoryWeight: (weights.categoryWeight / sum) * 100,
    locationWeight: (weights.locationWeight / sum) * 100,
    datetimeWeight: (weights.datetimeWeight / sum) * 100,
    brandColorWeight: (weights.brandColorWeight / sum) * 100,
  };
}

export function computeWeightedMatchScore(
  lost: LostItem,
  found: FoundItem,
  rawWeights: MatchingWeights = DEFAULT_MATCHING_WEIGHTS,
): MatchScoreBreakdown {
  const weights = normalizeWeights(rawWeights);

  const categoryScore = computeCategoryScore(lost.category, found.category);
  const brandColorScore = computeBrandColorScore(
    lost.brand,
    lost.color,
    found.brand,
    found.color,
  );
  const locationScore = computeLocationScore(lost.lastSeenLocation, found.foundLocation);
  const datetimeScore = computeDatetimeScore(lost.lastSeenAt, found.foundAt);

  const lostFullText = [
    lost.title,
    lost.description,
    lost.brand,
    lost.color,
    lost.distinguishingFeatures,
    ...(lost.aiExtractedTags ?? []),
  ].join(' ');
  const foundFullText = [
    found.title,
    found.description,
    found.brand,
    found.color,
    found.distinguishingFeatures,
    ...(found.aiExtractedTags ?? []),
  ].join(' ');

  let descriptionScore = Math.round(lexicalSimilarity(lostFullText, foundFullText) * 100);
  if (
    lost.embedding &&
    found.embedding &&
    lost.embedding.length > 0 &&
    lost.embedding.length === found.embedding.length
  ) {
    const embSim = Math.round(cosineSimilarity(lost.embedding, found.embedding) * 100);
    descriptionScore = Math.round(embSim * 0.65 + descriptionScore * 0.35);
  }

  // Image similarity: combines visual tags + embedding when image exists, otherwise color/category visual proxy
  let imageScore = 0;
  const hasLostImage = Boolean(lost.imageUrl);
  const hasFoundImage = found.imageUrls && found.imageUrls.length > 0;
  if (hasLostImage && hasFoundImage) {
    const tagSim = lexicalSimilarity(
      (lost.aiExtractedTags ?? []).join(' ') + ' ' + lost.color + ' ' + lost.brand,
      (found.aiExtractedTags ?? []).join(' ') + ' ' + found.color + ' ' + found.brand,
    );
    const embBoost =
      lost.embedding && found.embedding && lost.embedding.length === found.embedding.length
        ? cosineSimilarity(lost.embedding, found.embedding)
        : tagSim;
    imageScore = Math.round(
      Math.min(100, (tagSim * 0.45 + embBoost * 0.35 + (brandColorScore / 100) * 0.2) * 100),
    );
  } else if (hasLostImage || hasFoundImage) {
    // Only one side uploaded a photo; infer visual alignment from AI-extracted tags & color/brand
    const tagSim = lexicalSimilarity(
      (lost.aiExtractedTags ?? []).join(' ') + ' ' + lost.title + ' ' + lost.color,
      (found.aiExtractedTags ?? []).join(' ') + ' ' + found.title + ' ' + found.color,
    );
    imageScore = Math.round(Math.min(92, (tagSim * 0.6 + (brandColorScore / 100) * 0.4) * 100));
  } else {
    imageScore = Math.round((brandColorScore * 0.6 + categoryScore * 0.4));
  }

  const weighted =
    (imageScore * weights.imageWeight +
      descriptionScore * weights.descriptionWeight +
      categoryScore * weights.categoryWeight +
      locationScore * weights.locationWeight +
      datetimeScore * weights.datetimeWeight +
      brandColorScore * weights.brandColorWeight) /
    100;

  const overallScore = Math.max(0, Math.min(99, Math.round(weighted)));

  const matchingCharacteristics: string[] = [];
  const differences: string[] = [];

  if (categoryScore === 100) {
    matchingCharacteristics.push(`Exact category match (${lost.category})`);
  } else if (categoryScore > 0) {
    differences.push(`Different categories (${lost.category} vs ${found.category})`);
  } else {
    differences.push(`Unrelated categories (${lost.category} vs ${found.category})`);
  }

  if (brandColorScore >= 75) {
    matchingCharacteristics.push(
      `Matching brand/color attributes (${lost.color || 'unspecified'} / ${lost.brand || 'unbranded'})`,
    );
  } else if (brandColorScore <= 30) {
    differences.push(
      `Color or brand mismatch (${lost.color || 'N/A'} ${lost.brand || ''} vs ${found.color || 'N/A'} ${found.brand || ''})`.trim(),
    );
  }

  if (locationScore >= 70) {
    matchingCharacteristics.push(`Close campus location proximity (${lost.lastSeenLocation} / ${found.foundLocation})`);
  } else {
    differences.push(`Different reported locations (${lost.lastSeenLocation} vs ${found.foundLocation})`);
  }

  if (datetimeScore >= 75) {
    matchingCharacteristics.push('Consistent timeline between last-seen and found timestamps');
  } else if (datetimeScore <= 25) {
    differences.push('Large or inverted time gap between lost and found reports');
  }

  if (descriptionScore >= 60) {
    matchingCharacteristics.push('High semantic overlap in item descriptions and visual tags');
  }

  if (matchingCharacteristics.length === 0) {
    matchingCharacteristics.push('Partial keyword overlap across report metadata');
  }

  const explanation = `Weighted AI ranking score of ${overallScore}% combining visual alignment (${imageScore}%), description semantics (${descriptionScore}%), category (${categoryScore}%), location (${locationScore}%), timeline (${datetimeScore}%), and brand/color (${brandColorScore}%). Ranking indicator only — private ownership verification is required.`;

  return {
    overallScore,
    imageScore,
    descriptionScore,
    categoryScore,
    locationScore,
    datetimeScore,
    brandColorScore,
    matchingCharacteristics,
    differences,
    explanation,
  };
}
