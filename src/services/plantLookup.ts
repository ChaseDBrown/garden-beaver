/**
 * Custom Plant Species horticultural lookup pipeline.
 *
 * Sections:
 * - Code generation (`makeThreeLetterCode`, `buildTakenCodeSet`, `makeUniqueThreeLetterCode`)
 * - Offline heuristic inference (`inferOfflineHeuristic`)
 * - Local library & cultivar matching (`findSpeciesMatch`, `findExactLocalMatch`, `findHorticulturalIndexMatch`)
 * - Public botanical API fallback (`lookupPublicBotanicalApi` — Wikipedia Search + Wikidata)
 * - AI proxy / direct BYOK transport (`attemptDirectByokLookup`, `tryAiPlantLookup`, `lookupPlantSpeciesWithAi`)
 * - Orchestration entry point (`lookupPlantSpeciesSpecs`)
 */
import { STARTER_PLANT_CATALOG } from '../data/plantCatalog';
import type { FoliageType, MoistureLevel, PlantSpecies, VerticalStratum } from '../types/domain';
import {
  loadVisionSettings,
  toProviderTargetConfig,
  type VisionSettings,
} from './appPrefs';
import {
  extractTextFromProviderResponse,
  formatProviderPlantLookupRequest,
} from './providerTransport';

export type PlantLookupProvider = 'auto' | 'local-openai' | 'byok' | 'offline';

export interface PlantLookupOptions {
  provider?: PlantLookupProvider;
  visionSettings?: VisionSettings;
  fetchFn?: typeof fetch;
  existingCodes?: Iterable<string>;
  customSpecies?: readonly PlantSpecies[];
  excludeSpeciesId?: string;
}

export type PlantSpeciesDraft = Omit<PlantSpecies, 'id' | 'isCustom'>;

export interface PlantLookupResult {
  source:
    | 'custom-species'
    | 'catalog-match'
    | 'horticultural-index'
    | 'ai-provider'
    | 'botanical-api'
    | 'offline-heuristic';
  draft: PlantSpeciesDraft;
  apiSourceLabel?: string;
  warning?: string;
}

const VALID_STRATA: readonly VerticalStratum[] = ['Groundcover', 'Perennial', 'Shrub', 'Tree'];
const VALID_FOLIAGE: readonly FoliageType[] = ['Evergreen', 'Deciduous'];
const VALID_MOISTURE: readonly MoistureLevel[] = ['Dry', 'Medium', 'Wet'];

const BOTANICAL_API_TIMEOUT_MS = 6000;

function makeThreeLetterCode(name: string): string {
  const letters = name
    .toUpperCase()
    .replace(/[^A-Z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (letters.length >= 3) {
    return `${letters[0]![0]}${letters[1]![0]}${letters[2]![0]}`;
  }
  if (letters.length === 2) {
    const a = letters[0]!;
    const b = letters[1]!;
    return `${a[0]}${b[0]}${b[1] ?? a[1] ?? 'X'}`;
  }
  const single = letters[0] ?? 'PLT';
  return (single + 'PLT').slice(0, 3);
}

function buildTakenCodeSet(
  existingCodes?: Iterable<string>,
  customSpecies?: readonly PlantSpecies[],
  excludeSpeciesId?: string,
): Set<string> {
  const taken = new Set<string>();
  for (const sp of STARTER_PLANT_CATALOG) {
    if (sp.code) taken.add(sp.code.toUpperCase());
  }
  if (customSpecies) {
    for (const sp of customSpecies) {
      if (excludeSpeciesId && sp.id === excludeSpeciesId) continue;
      if (sp.code) taken.add(sp.code.toUpperCase());
    }
  }
  if (existingCodes) {
    for (const code of existingCodes) {
      if (code) taken.add(code.toUpperCase());
    }
  }
  return taken;
}

function makeUniqueThreeLetterCode(
  preferredCode: string,
  name: string,
  takenCodes: ReadonlySet<string>,
): string {
  const cleanPreferred = preferredCode.toUpperCase().replace(/[^A-Z]/g, '');
  const base =
    cleanPreferred.length === 3 ? cleanPreferred : makeThreeLetterCode(name);

  if (!takenCodes.has(base)) {
    return base;
  }

  const prefix = base.slice(0, 2);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let i = 0; i < alphabet.length; i += 1) {
    const candidate = `${prefix}${alphabet[i]}`;
    if (!takenCodes.has(candidate)) {
      return candidate;
    }
  }
  for (let i = 0; i < alphabet.length; i += 1) {
    for (let j = 0; j < alphabet.length; j += 1) {
      const candidate = `${base[0] ?? 'P'}${alphabet[i]}${alphabet[j]}`;
      if (!takenCodes.has(candidate)) {
        return candidate;
      }
    }
  }
  return base;
}

function normalizeHex(value: unknown, fallback: string): string {
  if (typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value.trim())) {
    return value.trim();
  }
  return fallback;
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

function inferOfflineHeuristic(query: string): PlantSpeciesDraft {
  const q = query.trim() || 'Custom Plant';
  const lower = q.toLowerCase();

  let stratum: VerticalStratum = 'Perennial';
  let foliage: FoliageType = 'Deciduous';
  let matureWidthFt = 2.5;
  let yearOneWidthFt = 1.2;
  let matureHeightFt = 2.5;
  let sunMinHours = 4;
  let sunMaxHours = 8;
  let moisture: MoistureLevel[] = ['Medium'];
  let bloomSeason = 'Summer';
  let bloomColor = '#D46A8E';
  const foliageColor = '#4E7D48';

  if (
    /(oak|quercus|maple|acer|birch|betula|dogwood|cornus|redbud|cercis|magnolia|pawpaw|asimina|pine|pinus|cedar|cedrus|spruce|picea|cypress|taxodium|beech|fagus|tulip|liriodendron|serviceberry|amelanchier|crape myrtle|lagerstroemia|ginkgo|elm|ulmus|tree)/.test(
      lower,
    )
  ) {
    stratum = 'Tree';
    matureWidthFt = 20;
    yearOneWidthFt = 5;
    matureHeightFt = 28;
    sunMinHours = 5;
    sunMaxHours = 10;
    bloomSeason = 'Spring';
    bloomColor = '#F3EFE6';
  } else if (
    /(hydrangea|azalea|holly|ilex|boxwood|buxus|viburnum|shrub|bush|camellia|abelia|spirea|weigela|rhododendron|laurel|kalmia|forsythia|lilac|syringa|clethra|itea|fothergilla|elderberry|sambucus|ninebark|physocarpus|rose|rosa|butterfly bush|buddleia|jasmine|clematis|wisteria|honeysuckle|lonicera|vine)/.test(
      lower,
    )
  ) {
    stratum = 'Shrub';
    matureWidthFt = 4.5;
    yearOneWidthFt = 2;
    matureHeightFt = 4.5;
    foliage = /(holly|ilex|boxwood|buxus|camellia|rhododendron|laurel|kalmia|evergreen)/.test(lower)
      ? 'Evergreen'
      : 'Deciduous';
    bloomSeason = 'Spring–Summer';
    bloomColor = '#E8DCE4';
  } else if (
    /(creeping|thyme|thymus|ajuga|pachysandra|sedge|carex|groundcover|ground cover|vinca|mondo|ophiopogon|liriope|juniper|clover|trifolium|moss|subulata|stonecrop|mazus|isotoma|asarum|wild ginger|bearberry|arctostaphylos)/.test(
      lower,
    )
  ) {
    stratum = 'Groundcover';
    foliage = /(moss|thyme|thymus|ajuga|pachysandra|vinca|mondo|ophiopogon|liriope|juniper|asarum|arctostaphylos)/.test(
      lower,
    )
      ? 'Evergreen'
      : 'Deciduous';
    matureWidthFt = 1.8;
    yearOneWidthFt = 0.9;
    matureHeightFt = 0.5;
  } else if (
    /(grass|bluestem|schizachyrium|muhly|muhlenbergia|panicum|switchgrass|pennisetum|fountain grass|miscanthus|festuca|fescue|feather reed|calamagrostis)/.test(
      lower,
    )
  ) {
    stratum = 'Perennial';
    matureWidthFt = 3;
    yearOneWidthFt = 1.4;
    matureHeightFt = 3.5;
    sunMinHours = 6;
    sunMaxHours = 10;
    moisture = ['Dry', 'Medium'];
    bloomSeason = 'Late Summer–Fall';
    bloomColor = '#D8C7A8';
  }

  if (
    /(fern|hosta|shade|astilbe|hellebor|ginger|woodruff|foamflower|tiarella|coral|heuchera|toad|tricyrtis|solomon|polygonatum|lungwort|pulmonaria|bleeding heart|dicentra|brunnera|epimedium|hakonechloa)/.test(
      lower,
    )
  ) {
    sunMinHours = 1;
    sunMaxHours = 4.5;
    bloomColor = '#EAE8DC';
  } else if (
    /(lavender|lavandula|sage|salvia|rosemary|rosmarinus|yarrow|achillea|sedum|cone|echinacea|rudbeckia|coreopsis|bluestem|muhly|thyme|agastache|verbena|gaura|milkweed|asclepias|penstemon|liatris|perovskia|catmint|nepeta)/.test(
      lower,
    )
  ) {
    sunMinHours = 6;
    sunMaxHours = 10;
    moisture = ['Dry', 'Medium'];
  } else if (
    /(swamp|marsh|iris|lobelia|willow|salix|elderberry|sweetspire|clethra|cardinal|hibiscus|canna|rush|juncus|buttonbush|cephalanthus|joe pye|eutrochium)/.test(
      lower,
    )
  ) {
    moisture = ['Medium', 'Wet'];
  }

  if (
    /(evergreen|pine|pinus|spruce|picea|cedar|cedrus|holly|ilex|boxwood|buxus|hellebor|yucca|mahonia)/.test(
      lower,
    )
  ) {
    foliage = 'Evergreen';
  }

  if (/(dwarf|compact|miniature|tiny|low-growing)/.test(lower)) {
    matureWidthFt = roundTenth(Math.max(0.8, matureWidthFt * 0.6));
    yearOneWidthFt = roundTenth(Math.max(0.4, yearOneWidthFt * 0.65));
    matureHeightFt = roundTenth(Math.max(0.4, matureHeightFt * 0.6));
  } else if (/(giant|tall|columnar)/.test(lower)) {
    matureHeightFt = roundTenth(Math.min(100, matureHeightFt * 1.35));
  }

  return {
    code: makeThreeLetterCode(q),
    commonName: q,
    botanicalName: `${q.split(/\s+/)[0] ?? 'Plantus'} spp.`,
    stratum,
    foliage,
    matureWidthFt,
    yearOneWidthFt,
    matureHeightFt,
    sunMinHours,
    sunMaxHours,
    zoneMin: 5,
    zoneMax: 8,
    moisture,
    bloomSeason,
    bloomColor,
    foliageColor,
    notes: 'Estimated locally; verify mature spread and sun range for your cultivar.',
  };
}

function toUniqueSpeciesDraft(
  species: PlantSpecies,
  takenCodes: ReadonlySet<string>,
): PlantSpeciesDraft {
  const { id: _id, isCustom: _c, ...rest } = species;
  void _id;
  void _c;
  return {
    ...rest,
    code: makeUniqueThreeLetterCode(rest.code, rest.commonName, takenCodes),
  };
}

function findSpeciesMatch(
  list: readonly PlantSpecies[],
  query: string,
  mode: 'exact' | 'substring',
): PlantSpecies | undefined {
  const q = query.trim().toLowerCase();
  if (q.length < 3) return undefined;
  if (mode === 'exact') {
    return list.find(
      (s) => s.commonName.toLowerCase() === q || s.botanicalName.toLowerCase() === q,
    );
  }
  return list.find(
    (s) => s.commonName.toLowerCase().includes(q) || s.botanicalName.toLowerCase().includes(q),
  );
}

function findCatalogMatch(query: string): PlantSpecies | undefined {
  return (
    findSpeciesMatch(STARTER_PLANT_CATALOG, query, 'exact') ??
    findSpeciesMatch(STARTER_PLANT_CATALOG, query, 'substring')
  );
}

function filterCustomSpecies(
  customSpecies?: readonly PlantSpecies[],
  excludeSpeciesId?: string,
): readonly PlantSpecies[] {
  if (!customSpecies || customSpecies.length === 0) return [];
  if (!excludeSpeciesId) return customSpecies;
  return customSpecies.filter((s) => s.id !== excludeSpeciesId);
}

interface ParsedCultivarQuery {
  rawQuery: string;
  cleanedQuery: string;
  strippedParent?: string;
  exactParentCandidates: string[];
  hasExplicitCultivar: boolean;
}

function parseCultivarQuery(query: string): ParsedCultivarQuery {
  const rawQuery = query.trim();
  const cleanedQuery = rawQuery.replace(/[®™]/g, '').replace(/\s+/g, ' ').trim();

  // Strip quoted cultivar names ('Limelight', "Red Sunset") or "cv. X"
  const withoutQuoted = cleanedQuery
    .replace(/\s*['‘’][^'‘’]+['‘’]/g, '')
    .replace(/\s*["“”][^"“”]+["“”]/g, '')
    .replace(/\s+\bcv\.?\s+[A-Z][\w-]*(?:\s+[A-Z][\w-]*)?/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const hasExplicitCultivar = withoutQuoted.length >= 3 && withoutQuoted !== cleanedQuery;
  const exactParentCandidates: string[] = [];

  // Trailing parent noun/genus fallback for multi-word nursery names
  // e.g. "Firelight Tidbit Hydrangea" -> "Hydrangea", "Acer rubrum Burgundy Belle" -> "Acer rubrum"
  const tokens = withoutQuoted.split(/\s+/).filter(Boolean);
  if (tokens.length >= 2) {
    const firstTwo = `${tokens[0]} ${tokens[1]}`;
    if (firstTwo.length >= 5) {
      exactParentCandidates.push(firstTwo);
    }
    const lastToken = tokens[tokens.length - 1]!;
    if (lastToken.length >= 4 && !exactParentCandidates.includes(lastToken)) {
      exactParentCandidates.push(lastToken);
    }
  }

  return {
    rawQuery,
    cleanedQuery,
    strippedParent: hasExplicitCultivar ? withoutQuoted : undefined,
    exactParentCandidates,
    hasExplicitCultivar,
  };
}

interface HorticulturalIndexEntry {
  commonName: string;
  botanicalName: string;
  stratum: VerticalStratum;
  foliage: FoliageType;
  matureWidthFt: number;
  yearOneWidthFt: number;
  matureHeightFt: number;
  sunMinHours: number;
  sunMaxHours: number;
  zoneMin: number;
  zoneMax: number;
  moisture: MoistureLevel[];
  bloomSeason: string;
  bloomColor: string;
  foliageColor: string;
  notes: string;
  aliases?: string[];
}

let cachedHorticulturalIndexPromise: Promise<readonly HorticulturalIndexEntry[]> | null = null;

async function loadHorticulturalIndex(): Promise<readonly HorticulturalIndexEntry[]> {
  if (!cachedHorticulturalIndexPromise) {
    cachedHorticulturalIndexPromise = import('../data/horticulturalIndex.json')
      .then((mod) => (Array.isArray(mod.default) ? (mod.default as HorticulturalIndexEntry[]) : []))
      .catch(() => []);
  }
  return cachedHorticulturalIndexPromise;
}

function matchIndexEntry(
  entries: readonly HorticulturalIndexEntry[],
  query: string,
  exactOnly = false,
): HorticulturalIndexEntry | undefined {
  const q = query.trim().toLowerCase();
  if (q.length < 3) return undefined;
  const exact = entries.find(
    (e) =>
      e.commonName.toLowerCase() === q ||
      e.botanicalName.toLowerCase() === q ||
      e.aliases?.some((a) => a.toLowerCase() === q),
  );
  if (exact || exactOnly) return exact;
  return entries.find(
    (e) =>
      e.commonName.toLowerCase().includes(q) ||
      e.botanicalName.toLowerCase().includes(q) ||
      e.aliases?.some((a) => a.toLowerCase().includes(q)),
  );
}

interface IndexMatchResult {
  draft: PlantSpeciesDraft;
  matchedParentName?: string;
}

async function findExactLocalMatch(
  query: string,
  takenCodes: ReadonlySet<string>,
  customSpecies: readonly PlantSpecies[],
): Promise<PlantLookupResult | null> {
  const parsed = parseCultivarQuery(query);
  const customHit = findSpeciesMatch(customSpecies, parsed.cleanedQuery, 'exact');
  if (customHit) {
    return {
      source: 'custom-species',
      draft: toUniqueSpeciesDraft(customHit, takenCodes),
    };
  }

  const starterHit = findSpeciesMatch(STARTER_PLANT_CATALOG, parsed.cleanedQuery, 'exact');
  if (starterHit) {
    return {
      source: 'catalog-match',
      draft: toUniqueSpeciesDraft(starterHit, takenCodes),
    };
  }

  const entries = await loadHorticulturalIndex();
  if (entries.length > 0) {
    const indexHit = matchIndexEntry(entries, parsed.cleanedQuery, true);
    if (indexHit) {
      const { aliases: _a, ...rest } = indexHit;
      void _a;
      return {
        source: 'horticultural-index',
        draft: {
          ...rest,
          code: makeUniqueThreeLetterCode(makeThreeLetterCode(rest.commonName), rest.commonName, takenCodes),
        },
      };
    }
  }

  return null;
}

async function findHorticulturalIndexMatch(
  query: string,
  takenCodes: ReadonlySet<string>,
  allowParentFallback = true,
  customSpecies: readonly PlantSpecies[] = [],
): Promise<IndexMatchResult | null> {
  const entries = await loadHorticulturalIndex();
  if (entries.length === 0) return null;

  const parsed = parseCultivarQuery(query);
  const direct = matchIndexEntry(entries, parsed.cleanedQuery);
  if (direct) {
    const { aliases: _a, ...rest } = direct;
    void _a;
    return {
      draft: {
        ...rest,
        code: makeUniqueThreeLetterCode(makeThreeLetterCode(rest.commonName), rest.commonName, takenCodes),
      },
    };
  }

  if (!allowParentFallback) return null;

  if (parsed.strippedParent) {
    const parentCustom =
      findSpeciesMatch(customSpecies, parsed.strippedParent, 'exact') ??
      findSpeciesMatch(customSpecies, parsed.strippedParent, 'substring');
    if (parentCustom) {
      return {
        draft: toUniqueSpeciesDraft(parentCustom, takenCodes),
        matchedParentName: parentCustom.commonName,
      };
    }
    const parentCatalog = findCatalogMatch(parsed.strippedParent);
    if (parentCatalog) {
      return {
        draft: toUniqueSpeciesDraft(parentCatalog, takenCodes),
        matchedParentName: parentCatalog.commonName,
      };
    }
    const parentIndex = matchIndexEntry(entries, parsed.strippedParent);
    if (parentIndex) {
      const { aliases: _a, ...rest } = parentIndex;
      void _a;
      return {
        draft: {
          ...rest,
          code: makeUniqueThreeLetterCode(makeThreeLetterCode(rest.commonName), rest.commonName, takenCodes),
        },
        matchedParentName: parentIndex.commonName,
      };
    }
  }

  // Only match exact parent species/aliases for unquoted multi-word queries when explicit cultivar or post-API fallback
  for (const candidate of parsed.exactParentCandidates) {
    const exactCustom = findSpeciesMatch(customSpecies, candidate, 'exact');
    if (exactCustom) {
      return {
        draft: toUniqueSpeciesDraft(exactCustom, takenCodes),
        matchedParentName: exactCustom.commonName,
      };
    }
    const exactCatalog = findSpeciesMatch(STARTER_PLANT_CATALOG, candidate, 'exact');
    if (exactCatalog) {
      return {
        draft: toUniqueSpeciesDraft(exactCatalog, takenCodes),
        matchedParentName: exactCatalog.commonName,
      };
    }
    const exactIndex = matchIndexEntry(entries, candidate, true);
    if (exactIndex) {
      const { aliases: _a, ...rest } = exactIndex;
      void _a;
      return {
        draft: {
          ...rest,
          code: makeUniqueThreeLetterCode(makeThreeLetterCode(rest.commonName), rest.commonName, takenCodes),
        },
        matchedParentName: exactIndex.commonName,
      };
    }
  }

  return null;
}

function sanitizeDraft(raw: Record<string, unknown>, fallback: PlantSpeciesDraft): PlantSpeciesDraft {
  const stratum = VALID_STRATA.includes(raw.stratum as VerticalStratum)
    ? (raw.stratum as VerticalStratum)
    : fallback.stratum;
  const foliage = VALID_FOLIAGE.includes(raw.foliage as FoliageType)
    ? (raw.foliage as FoliageType)
    : fallback.foliage;

  const matureWidthFt = clampNum(raw.matureWidthFt, 0.5, 80, fallback.matureWidthFt);
  const yearOneWidthFt = clampNum(
    raw.yearOneWidthFt,
    0.25,
    matureWidthFt,
    Math.min(fallback.yearOneWidthFt, matureWidthFt),
  );
  const matureHeightFt = clampNum(raw.matureHeightFt, 0.1, 120, fallback.matureHeightFt);

  const sunMinHours = clampNum(raw.sunMinHours, 0, 12, fallback.sunMinHours);
  const sunMaxHours = clampNum(
    raw.sunMaxHours,
    sunMinHours,
    12,
    Math.max(sunMinHours, fallback.sunMaxHours),
  );
  const zoneMin = Math.round(clampNum(raw.zoneMin, 2, 11, fallback.zoneMin));
  const zoneMax = Math.round(
    clampNum(raw.zoneMax, zoneMin, 11, Math.max(zoneMin, fallback.zoneMax)),
  );

  const rawMoisture = Array.isArray(raw.moisture)
    ? raw.moisture.filter((m): m is MoistureLevel => VALID_MOISTURE.includes(m as MoistureLevel))
    : [];
  const moisture: MoistureLevel[] = rawMoisture.length > 0 ? rawMoisture : fallback.moisture;

  const rawCode = typeof raw.code === 'string' ? raw.code.toUpperCase().replace(/[^A-Z]/g, '') : '';
  const code = rawCode.length === 3 ? rawCode : fallback.code;

  return {
    code,
    commonName:
      typeof raw.commonName === 'string' && raw.commonName.trim()
        ? raw.commonName.trim()
        : fallback.commonName,
    botanicalName:
      typeof raw.botanicalName === 'string' && raw.botanicalName.trim()
        ? raw.botanicalName.trim()
        : fallback.botanicalName,
    stratum,
    foliage,
    matureWidthFt,
    yearOneWidthFt,
    matureHeightFt,
    sunMinHours,
    sunMaxHours,
    zoneMin,
    zoneMax,
    moisture,
    bloomSeason:
      typeof raw.bloomSeason === 'string' && raw.bloomSeason.trim()
        ? raw.bloomSeason.trim()
        : fallback.bloomSeason,
    bloomColor: normalizeHex(raw.bloomColor, fallback.bloomColor),
    foliageColor: normalizeHex(raw.foliageColor, fallback.foliageColor),
    notes:
      typeof raw.notes === 'string' && raw.notes.trim() ? raw.notes.trim() : fallback.notes,
  };
}

interface PlantLookupProxyResponse {
  ok?: boolean;
  provider?: string;
  model?: string;
  rawText?: string;
  error?: string | { message?: string };
}

function parseRawLookupJson(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch?.[1] ? fenceMatch[1].trim() : trimmed;
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    } else {
      throw new Error('Response did not contain a valid JSON object.');
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Response JSON must be an object.');
  }
  return parsed as Record<string, unknown>;
}

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function firstTwoSentences(text: string, maxLen = 220): string {
  const cleaned = stripHtmlTags(text);
  if (!cleaned) return '';
  const sentences = cleaned.match(/[^.!?]+[.!?]+/g);
  const combined = sentences ? sentences.slice(0, 2).join(' ').trim() : cleaned;
  if (combined.length <= maxLen) return combined;
  return `${combined.slice(0, maxLen - 1).trimEnd()}…`;
}

function extractLengthFt(text: string, pattern: RegExp): number | undefined {
  const match = text.match(pattern);
  if (!match) return undefined;
  const first = Number(match[1]);
  const second = match[2] ? Number(match[2]) : first;
  const unit = (match[3] ?? '').toLowerCase();
  if (!Number.isFinite(first) || !Number.isFinite(second)) return undefined;
  const avg = (first + second) / 2;
  if (unit.startsWith('m') && !unit.startsWith('mi')) {
    return roundTenth(avg * 3.28084);
  }
  if (unit.startsWith('cm')) {
    return roundTenth(avg / 30.48);
  }
  if (unit.startsWith('in')) {
    return roundTenth(avg / 12);
  }
  return roundTenth(avg);
}

const BLOOM_COLOR_HEX_MAP: Array<[RegExp, string]> = [
  [/\b(white|cream|ivory)\b/i, '#F4F1EA'],
  [/\b(pink|rose|magenta)\b/i, '#D97296'],
  [/\b(purple|violet|lavender|lilac)\b/i, '#8E6CB8'],
  [/\b(blue|indigo)\b/i, '#5B7CC9'],
  [/\b(yellow|gold|golden)\b/i, '#E2BA3B'],
  [/\b(orange|coral|apricot)\b/i, '#E07A3F'],
  [/\b(red|crimson|scarlet)\b/i, '#C94444'],
];

export function extractTraitsFromSummary(
  summaryText: string,
  baseDraft: PlantSpeciesDraft,
): PlantSpeciesDraft {
  const text = stripHtmlTags(summaryText);
  if (!text) return baseDraft;
  const lower = text.toLowerCase();

  let stratum = baseDraft.stratum;
  if (/\b(deciduous|evergreen|ornamental|canopy|understory)?\s*tree\b/.test(lower)) {
    stratum = 'Tree';
  } else if (/\b(shrub|bush|woody vine|climbing vine|liana)\b/.test(lower)) {
    stratum = 'Shrub';
  } else if (/\b(groundcover|ground cover|mat-forming|creeping perennial)\b/.test(lower)) {
    stratum = 'Groundcover';
  } else if (/\b(herbaceous perennial|perennial)\b/.test(lower)) {
    stratum = 'Perennial';
  }

  let foliage = baseDraft.foliage;
  if (/\bevergreen\b/.test(lower)) {
    foliage = 'Evergreen';
  } else if (/\bdeciduous\b/.test(lower)) {
    foliage = 'Deciduous';
  }

  const parsedHeight = extractLengthFt(
    lower,
    /(?:grows?(?:\s+up)?\s+to|height(?:\s+of)?|tall\s+as|reaches?)\s+(\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(\d+(?:\.\d+)?))?\s*(feet|foot|ft|meters?|metres?|m|cm|inches|in)\b/i,
  );
  const parsedSpread = extractLengthFt(
    lower,
    /(?:spread(?:\s+of)?|wide|width(?:\s+of)?)\s+(\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(\d+(?:\.\d+)?))?\s*(feet|foot|ft|meters?|metres?|m|cm|inches|in)\b/i,
  );

  let matureHeightFt = baseDraft.matureHeightFt;
  if (parsedHeight !== undefined) {
    matureHeightFt = clampNum(parsedHeight, 0.2, 120, baseDraft.matureHeightFt);
  } else if (stratum !== baseDraft.stratum) {
    matureHeightFt = stratum === 'Tree' ? 25 : stratum === 'Shrub' ? 5 : stratum === 'Groundcover' ? 0.5 : 2.5;
  }

  let matureWidthFt = baseDraft.matureWidthFt;
  if (parsedSpread !== undefined) {
    matureWidthFt = clampNum(parsedSpread, 0.5, 80, baseDraft.matureWidthFt);
  } else if (stratum !== baseDraft.stratum) {
    matureWidthFt = stratum === 'Tree' ? 18 : stratum === 'Shrub' ? 4.5 : stratum === 'Groundcover' ? 1.8 : 2.5;
  }

  const yearOneWidthFt = roundTenth(
    clampNum(matureWidthFt * 0.4, 0.25, matureWidthFt, baseDraft.yearOneWidthFt),
  );

  let sunMinHours = baseDraft.sunMinHours;
  let sunMaxHours = baseDraft.sunMaxHours;
  if (/full sun to part(?:ial)? shade/.test(lower)) {
    sunMinHours = 4;
    sunMaxHours = 9;
  } else if (/\bfull sun\b/.test(lower)) {
    sunMinHours = 6;
    sunMaxHours = 10;
  } else if (/\b(part(?:ial)? shade|dappled shade|filtered light)\b/.test(lower)) {
    sunMinHours = 2.5;
    sunMaxHours = 5.5;
  } else if (/\b(full shade|deep shade)\b/.test(lower)) {
    sunMinHours = 1;
    sunMaxHours = 3.5;
  }

  let moisture = baseDraft.moisture;
  if (/\b(drought[- ]tolerant|dry soil|arid|xeric)\b/.test(lower)) {
    moisture = ['Dry', 'Medium'];
  } else if (/\b(wetland|bog|marsh|riparian|wet soil|moist to wet)\b/.test(lower)) {
    moisture = ['Medium', 'Wet'];
  }

  let zoneMin = baseDraft.zoneMin;
  let zoneMax = baseDraft.zoneMax;
  const zoneRangeMatch = lower.match(
    /(?:hardiness\s+)?zones?\s+(\d{1,2})\s*(?:-|–|to|through)\s*(\d{1,2})/,
  );
  if (zoneRangeMatch) {
    const z1 = Math.round(clampNum(zoneRangeMatch[1], 2, 11, zoneMin));
    const z2 = Math.round(clampNum(zoneRangeMatch[2], z1, 11, zoneMax));
    zoneMin = z1;
    zoneMax = z2;
  }

  let bloomSeason = baseDraft.bloomSeason;
  if (/\bblooms?\s+(?:in\s+)?(spring|summer|fall|autumn|winter)\b/i.test(lower)) {
    const m = lower.match(/\bblooms?\s+(?:in\s+)?(spring|summer|fall|autumn|winter)\b/i);
    if (m?.[1]) {
      const s = m[1].toLowerCase() === 'autumn' ? 'Fall' : m[1][0]!.toUpperCase() + m[1].slice(1).toLowerCase();
      bloomSeason = s;
    }
  }

  let bloomColor = baseDraft.bloomColor;
  for (const [regex, hex] of BLOOM_COLOR_HEX_MAP) {
    if (regex.test(lower)) {
      bloomColor = hex;
      break;
    }
  }

  const summaryNote = firstTwoSentences(text);

  return {
    ...baseDraft,
    stratum,
    foliage,
    matureHeightFt,
    matureWidthFt,
    yearOneWidthFt,
    sunMinHours,
    sunMaxHours,
    moisture,
    zoneMin,
    zoneMax,
    bloomSeason,
    bloomColor,
    notes: summaryNote || baseDraft.notes,
  };
}

interface WikiSearchItem {
  title?: string;
  snippet?: string;
}

interface MediaWikiSearchResponse {
  query?: {
    search?: WikiSearchItem[];
    pages?: Record<
      string,
      {
        title?: string;
        extract?: string;
        pageprops?: {
          wikibase_item?: string;
        };
      }
    >;
  };
}

interface WikidataClaimValue {
  mainsnak?: {
    datavalue?: {
      value?:
        | string
        | {
            amount?: string;
            unit?: string;
          };
    };
  };
}

interface WikidataEntitiesResponse {
  entities?: Record<
    string,
    {
      labels?: {
        en?: { value?: string };
      };
      claims?: Record<string, WikidataClaimValue[]>;
    }
  >;
}

const PLANT_SNIPPET_RE =
  /\b(plant|tree|shrub|flower|flowering|perennial|cultivar|species|genus|botanical|flora|ornamental|herbaceous|deciduous|evergreen|vine|fern|grass|garden|horticultur)/i;
const NON_PLANT_SNIPPET_RE =
  /\b(song|album|film|movie|novel|band|video game|television|episode|football|basketball|politician|disambiguation)\b/i;

function pickBestWikiSearchResult(
  results: readonly WikiSearchItem[],
  query: string,
): WikiSearchItem | undefined {
  if (results.length === 0) return undefined;
  const q = query.trim().toLowerCase();

  let best: WikiSearchItem | undefined;
  let bestScore = -Infinity;

  for (const item of results) {
    const title = item.title?.trim() ?? '';
    if (!title) continue;
    const titleLower = title.toLowerCase();
    const snippet = stripHtmlTags(item.snippet ?? '');

    if (titleLower.includes('(disambiguation)') || /\bmay refer to\b/i.test(snippet)) {
      continue;
    }

    let score = 0;
    if (titleLower === q) score += 12;
    else if (titleLower.includes(q)) score += 6;
    if (PLANT_SNIPPET_RE.test(snippet) || PLANT_SNIPPET_RE.test(title)) score += 8;
    if (NON_PLANT_SNIPPET_RE.test(snippet) || NON_PLANT_SNIPPET_RE.test(title)) score -= 15;

    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  return bestScore > -5 ? best : undefined;
}

function parseWikidataQuantityFt(claims: WikidataClaimValue[] | undefined): number | undefined {
  if (!Array.isArray(claims) || claims.length === 0) return undefined;
  for (const claim of claims) {
    const val = claim.mainsnak?.datavalue?.value;
    if (!val || typeof val !== 'object') continue;
    const rawAmount = Number(val.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) continue;
    const unitUri = val.unit ?? '';
    if (unitUri.endsWith('/Q11573')) {
      return roundTenth(rawAmount * 3.28084); // meter
    }
    if (unitUri.endsWith('/Q174728')) {
      return roundTenth(rawAmount / 30.48); // centimeter
    }
    if (unitUri.endsWith('/Q3710')) {
      return roundTenth(rawAmount); // foot
    }
    if (unitUri.endsWith('/Q218593')) {
      return roundTenth(rawAmount / 12); // inch
    }
  }
  return undefined;
}

function parseWikidataStringClaim(claims: WikidataClaimValue[] | undefined): string | undefined {
  if (!Array.isArray(claims) || claims.length === 0) return undefined;
  for (const claim of claims) {
    const val = claim.mainsnak?.datavalue?.value;
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return undefined;
}

async function fetchWikipediaAndWikidata(
  searchQuery: string,
  originalQuery: string,
  fetchFn: typeof fetch,
  takenCodes: ReadonlySet<string>,
): Promise<{ draft: PlantSpeciesDraft; apiSourceLabel: string } | null> {
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    searchQuery,
  )}&srlimit=5&format=json&origin=*`;

  const searchData = await fetchJsonWithTimeout<MediaWikiSearchResponse>(fetchFn, searchUrl);
  const searchHits = Array.isArray(searchData?.query?.search) ? searchData.query.search : [];
  const bestHit = pickBestWikiSearchResult(searchHits, searchQuery);
  if (!bestHit?.title) {
    return null;
  }

  const pageUrl = `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=extracts|pageprops&exintro=1&explaintext=1&redirects=1&titles=${encodeURIComponent(
    bestHit.title,
  )}`;
  const pageData = await fetchJsonWithTimeout<MediaWikiSearchResponse>(fetchFn, pageUrl);
  const pages = pageData?.query?.pages ? Object.values(pageData.query.pages) : [];
  const matchedPage = pages.find((p) => typeof p.extract === 'string' && p.extract.trim());
  const wikiExtract = matchedPage?.extract?.trim() ?? '';
  if (!wikiExtract) {
    return null;
  }

  const wikidataId = matchedPage?.pageprops?.wikibase_item?.trim();
  let wikidataTaxonName: string | undefined;
  let wikidataHeightFt: number | undefined;
  let wikidataWidthFt: number | undefined;
  let hasWikidata = false;

  if (wikidataId) {
    const wdUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
      wikidataId,
    )}&props=claims|labels&languages=en&format=json&origin=*`;
    const wdData = await fetchJsonWithTimeout<WikidataEntitiesResponse>(fetchFn, wdUrl);
    const entity = wdData?.entities?.[wikidataId];
    if (entity?.claims) {
      hasWikidata = true;
      wikidataTaxonName = parseWikidataStringClaim(entity.claims.P225);
      wikidataHeightFt = parseWikidataQuantityFt(entity.claims.P2048);
      wikidataWidthFt = parseWikidataQuantityFt(entity.claims.P2049);
    }
  }

  const pageTitle = matchedPage?.title?.trim() || bestHit.title.trim();
  const commonName = originalQuery.trim() || pageTitle;
  const botanicalName = wikidataTaxonName || pageTitle;
  const apiSourceLabel = hasWikidata ? 'Wikipedia & Wikidata' : 'Wikipedia';

  const heuristicBase = inferOfflineHeuristic(`${commonName} ${botanicalName}`);
  const enriched = extractTraitsFromSummary(wikiExtract, {
    ...heuristicBase,
    commonName,
    botanicalName,
  });

  const matureHeightFt =
    wikidataHeightFt !== undefined && enriched.matureHeightFt === heuristicBase.matureHeightFt
      ? clampNum(wikidataHeightFt, 0.2, 120, enriched.matureHeightFt)
      : enriched.matureHeightFt;
  const matureWidthFt =
    wikidataWidthFt !== undefined && enriched.matureWidthFt === heuristicBase.matureWidthFt
      ? clampNum(wikidataWidthFt, 0.5, 80, enriched.matureWidthFt)
      : enriched.matureWidthFt;

  return {
    apiSourceLabel,
    draft: {
      ...enriched,
      commonName,
      botanicalName,
      matureHeightFt,
      matureWidthFt,
      yearOneWidthFt: roundTenth(clampNum(matureWidthFt * 0.4, 0.25, matureWidthFt, enriched.yearOneWidthFt)),
      code: makeUniqueThreeLetterCode(enriched.code, commonName, takenCodes),
    },
  };
}

async function lookupPublicBotanicalApi(
  query: string,
  fetchFn: typeof fetch,
  takenCodes: ReadonlySet<string>,
): Promise<{ draft: PlantSpeciesDraft; apiSourceLabel: string; matchedParentName?: string } | null> {
  const parsed = parseCultivarQuery(query);
  const direct = await fetchWikipediaAndWikidata(parsed.cleanedQuery, query, fetchFn, takenCodes);
  if (direct) {
    return direct;
  }

  if (parsed.strippedParent) {
    const parentResult = await fetchWikipediaAndWikidata(
      parsed.strippedParent,
      query,
      fetchFn,
      takenCodes,
    );
    if (parentResult) {
      return {
        ...parentResult,
        matchedParentName: parentResult.draft.botanicalName || parsed.strippedParent,
      };
    }
  }

  return null;
}

async function fetchJsonWithTimeout<T>(
  fetchFn: typeof fetch,
  url: string,
  timeoutMs = BOTANICAL_API_TIMEOUT_MS,
): Promise<T | null> {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

async function attemptDirectByokLookup(
  settings: VisionSettings,
  query: string,
  fetchFn: typeof fetch,
  heuristic: PlantSpeciesDraft,
): Promise<PlantSpeciesDraft | null> {
  if (settings.mode !== 'byok') return null;
  const provider = toProviderTargetConfig(settings);
  if (provider.mode !== 'byok') return null;

  try {
    const req = formatProviderPlantLookupRequest({ provider, query });
    const headers: Record<string, string> = { ...req.headers };
    if (provider.byokProvider === 'anthropic') {
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
    }
    const res = await fetchFn(req.url, {
      method: req.method,
      headers,
      body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    const rawText = extractTextFromProviderResponse(provider.byokProvider, json);
    const parsed = parseRawLookupJson(rawText);
    return sanitizeDraft(parsed, heuristic);
  } catch {
    return null;
  }
}

async function tryAiPlantLookup(
  settings: VisionSettings,
  trimmed: string,
  fetchFn: typeof fetch,
  heuristic: PlantSpeciesDraft,
): Promise<{ draft: PlantSpeciesDraft; error?: undefined } | { draft?: undefined; error: string }> {
  const provider = toProviderTargetConfig(settings);
  try {
    const response = await fetchFn('/api/vision/plant-lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, query: trimmed }),
    });

    let json: PlantLookupProxyResponse | null = null;
    try {
      json = (await response.json()) as PlantLookupProxyResponse;
    } catch {
      json = null;
    }

    const extractError = () => {
      if (typeof json?.error === 'string' && json.error.trim()) return json.error.trim();
      if (
        json?.error &&
        typeof json.error === 'object' &&
        typeof json.error.message === 'string' &&
        json.error.message.trim()
      ) {
        return json.error.message.trim();
      }
      return null;
    };

    if (response.ok && json?.ok && typeof json.rawText === 'string') {
      const parsed = parseRawLookupJson(json.rawText);
      return { draft: sanitizeDraft(parsed, heuristic) };
    }

    const detail = extractError() ?? `HTTP ${response.status}`;

    // On static hosted builds (no /api/vision/* proxy), try direct browser fetch for BYOK
    if (settings.mode === 'byok' && (response.status === 404 || response.status === 405 || !json)) {
      const directDraft = await attemptDirectByokLookup(settings, trimmed, fetchFn, heuristic);
      if (directDraft) {
        return { draft: directDraft };
      }
    }

    return { error: `AI plant lookup failed (${detail})` };
  } catch (err) {
    if (settings.mode === 'byok') {
      const directDraft = await attemptDirectByokLookup(settings, trimmed, fetchFn, heuristic);
      if (directDraft) {
        return { draft: directDraft };
      }
    }
    const detail = err instanceof Error && err.message ? `: ${err.message}` : '';
    return { error: `AI plant lookup unreachable${detail}` };
  }
}

export async function lookupPlantSpeciesWithAi(
  query: string,
  options: PlantLookupOptions = {},
): Promise<{ ok: true; draft: PlantSpeciesDraft } | { ok: false; warning: string }> {
  const trimmed = query.trim();
  const heuristic = inferOfflineHeuristic(trimmed);
  const settings = options.visionSettings ?? loadVisionSettings();
  const fetchFn = options.fetchFn ?? globalThis.fetch;

  if (settings.mode !== 'local-openai' && settings.mode !== 'byok') {
    return { ok: false, warning: 'No AI provider is configured.' };
  }
  if (typeof fetchFn !== 'function') {
    return { ok: false, warning: 'AI plant lookup unreachable: fetch is unavailable.' };
  }

  const aiResult = await tryAiPlantLookup(settings, trimmed, fetchFn, heuristic);
  if (aiResult.draft) {
    return { ok: true, draft: aiResult.draft };
  }
  return { ok: false, warning: aiResult.error };
}

async function buildFallbackResult(
  trimmedQuery: string,
  heuristic: PlantSpeciesDraft,
  reasonPrefix: string,
  takenCodes: ReadonlySet<string>,
  customSpecies: readonly PlantSpecies[],
): Promise<PlantLookupResult> {
  const exactHit = await findExactLocalMatch(trimmedQuery, takenCodes, customSpecies);
  if (exactHit) {
    const label =
      exactHit.source === 'custom-species'
        ? 'loaded matching saved custom Plant Species.'
        : exactHit.source === 'catalog-match'
          ? 'loaded matching offline catalog template.'
          : 'loaded matching horticultural index entry.';
    return {
      ...exactHit,
      warning: reasonPrefix ? `${reasonPrefix}; ${label}` : undefined,
    };
  }

  const customSub = findSpeciesMatch(customSpecies, trimmedQuery, 'substring');
  if (customSub) {
    return {
      source: 'custom-species',
      draft: toUniqueSpeciesDraft(customSub, takenCodes),
      warning: reasonPrefix
        ? `${reasonPrefix}; loaded matching saved custom Plant Species.`
        : undefined,
    };
  }

  const catalogSub = findSpeciesMatch(STARTER_PLANT_CATALOG, trimmedQuery, 'substring');
  if (catalogSub) {
    return {
      source: 'catalog-match',
      draft: toUniqueSpeciesDraft(catalogSub, takenCodes),
      warning: reasonPrefix
        ? `${reasonPrefix}; loaded matching offline catalog template.`
        : undefined,
    };
  }

  const indexHit = await findHorticulturalIndexMatch(trimmedQuery, takenCodes, true, customSpecies);
  if (indexHit) {
    const parentNote = indexHit.matchedParentName
      ? `Matched parent species (${indexHit.matchedParentName}) — cultivar mature height/spread may differ.`
      : undefined;
    return {
      source: 'horticultural-index',
      draft: indexHit.draft,
      warning: reasonPrefix
        ? `${reasonPrefix}; ${parentNote ?? 'loaded matching horticultural index entry.'}`
        : parentNote,
    };
  }
  return {
    source: 'offline-heuristic',
    draft: {
      ...heuristic,
      code: makeUniqueThreeLetterCode(heuristic.code, trimmedQuery, takenCodes),
    },
    warning: reasonPrefix
      ? `${reasonPrefix}; populated deterministic offline estimate.`
      : undefined,
  };
}

/**
 * Looks up horticultural specifications for a custom Plant Species.
 * Chain:
 * 1. Exact local library match (saved custom species -> Starter Catalog -> Horticultural Index)
 * 2. Configured AI (proxy `/api/vision/plant-lookup`, or direct BYOK fetch on static hosts)
 * 3. Weaker local matches (substring custom/starter -> Horticultural Index & explicit cultivar parent)
 * 4. Keyless CORS-enabled public botanical API (Wikipedia Search + Wikidata)
 * 4b. Post-API parent-species fallback for unquoted multi-word nursery names
 * 5. Deterministic offline botanical heuristics
 */
export async function lookupPlantSpeciesSpecs(
  query: string,
  options: PlantLookupOptions = {},
): Promise<PlantLookupResult> {
  const trimmed = query.trim();
  const heuristic = inferOfflineHeuristic(trimmed);
  const customSpecies = filterCustomSpecies(options.customSpecies, options.excludeSpeciesId);
  const takenCodes = buildTakenCodeSet(
    options.existingCodes,
    options.customSpecies,
    options.excludeSpeciesId,
  );

  const requestedProvider = options.provider ?? 'auto';
  const fetchFn = options.fetchFn ?? globalThis.fetch;

  if (requestedProvider === 'offline' || typeof fetchFn !== 'function') {
    return buildFallbackResult(trimmed, heuristic, 'Using offline lookup', takenCodes, customSpecies);
  }

  // 1. Exact local library match short-circuits before AI or external network calls
  const exactLocalHit = await findExactLocalMatch(trimmed, takenCodes, customSpecies);
  if (exactLocalHit) {
    return exactLocalHit;
  }

  const settings = options.visionSettings ?? loadVisionSettings();
  let aiFailureReason: string | null = null;

  // 2. Configured AI provider
  if (settings.mode === 'local-openai' || settings.mode === 'byok') {
    const aiResult = await tryAiPlantLookup(settings, trimmed, fetchFn, heuristic);
    if (aiResult.draft) {
      return {
        source: 'ai-provider',
        draft: aiResult.draft,
      };
    }
    aiFailureReason = aiResult.error;
  }

  // 3. Weaker local matches (substring custom/starter -> Horticultural Index & explicit cultivar parent)
  const customSub = findSpeciesMatch(customSpecies, trimmed, 'substring');
  if (customSub) {
    return {
      source: 'custom-species',
      draft: toUniqueSpeciesDraft(customSub, takenCodes),
      warning: aiFailureReason
        ? `${aiFailureReason}; loaded matching saved custom Plant Species.`
        : undefined,
    };
  }

  const catalogSub = findSpeciesMatch(STARTER_PLANT_CATALOG, trimmed, 'substring');
  if (catalogSub) {
    return {
      source: 'catalog-match',
      draft: toUniqueSpeciesDraft(catalogSub, takenCodes),
      warning: aiFailureReason
        ? `${aiFailureReason}; loaded matching offline catalog template.`
        : undefined,
    };
  }

  const parsedQuery = parseCultivarQuery(trimmed);
  const indexHit = await findHorticulturalIndexMatch(
    trimmed,
    takenCodes,
    parsedQuery.hasExplicitCultivar,
    customSpecies,
  );
  if (indexHit) {
    const parentNote = indexHit.matchedParentName
      ? `Matched parent species (${indexHit.matchedParentName}) — cultivar mature height/spread may differ.`
      : undefined;
    return {
      source: 'horticultural-index',
      draft: indexHit.draft,
      warning: aiFailureReason
        ? `${aiFailureReason}; ${parentNote ?? 'loaded matching horticultural index entry.'}`
        : parentNote,
    };
  }

  // 4. Keyless, CORS-enabled Public Botanical API (Wikipedia Search + Wikidata)
  const botanicalResult = await lookupPublicBotanicalApi(trimmed, fetchFn, takenCodes);
  if (botanicalResult) {
    const parentNote = botanicalResult.matchedParentName
      ? `Matched parent species (${botanicalResult.matchedParentName}) via ${botanicalResult.apiSourceLabel} — cultivar mature height/spread may differ.`
      : undefined;
    return {
      source: 'botanical-api',
      draft: botanicalResult.draft,
      apiSourceLabel: botanicalResult.apiSourceLabel,
      warning: aiFailureReason
        ? `${aiFailureReason}; ${parentNote ?? `matched via ${botanicalResult.apiSourceLabel} — review sun/spread.`}`
        : parentNote,
    };
  }

  // 4b. Post-API parent-species fallback for unquoted multi-word nursery names
  if (!parsedQuery.hasExplicitCultivar && parsedQuery.exactParentCandidates.length > 0) {
    const postApiParentHit = await findHorticulturalIndexMatch(trimmed, takenCodes, true, customSpecies);
    if (postApiParentHit) {
      const parentNote = postApiParentHit.matchedParentName
        ? `Matched parent species (${postApiParentHit.matchedParentName}) — cultivar mature height/spread may differ.`
        : undefined;
      return {
        source: 'horticultural-index',
        draft: postApiParentHit.draft,
        warning: aiFailureReason
          ? `${aiFailureReason}; ${parentNote ?? 'loaded matching horticultural index entry.'}`
          : parentNote,
      };
    }
  }

  // 5. Deterministic offline heuristics
  return {
    source: 'offline-heuristic',
    draft: {
      ...heuristic,
      code: makeUniqueThreeLetterCode(heuristic.code, trimmed, takenCodes),
    },
    warning: aiFailureReason
      ? `${aiFailureReason}; populated deterministic offline estimate.`
      : 'No botanical database match found; populated deterministic offline estimate.',
  };
}
