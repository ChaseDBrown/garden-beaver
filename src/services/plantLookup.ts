import { STARTER_PLANT_CATALOG } from '../data/plantCatalog';
import type { FoliageType, MoistureLevel, PlantSpecies, VerticalStratum } from '../types/domain';

export type PlantLookupProvider = 'auto' | 'local-openai' | 'openai' | 'offline';

export interface PlantLookupOptions {
  provider?: PlantLookupProvider;
  endpoint?: string;
  apiKey?: string;
  model?: string;
  fetchFn?: typeof fetch;
}

export type PlantSpeciesDraft = Omit<PlantSpecies, 'id' | 'isCustom'>;

export interface PlantLookupResult {
  source: 'catalog-match' | 'ai-provider' | 'offline-heuristic';
  draft: PlantSpeciesDraft;
  warning?: string;
}

const VALID_STRATA: readonly VerticalStratum[] = ['Groundcover', 'Perennial', 'Shrub', 'Tree'];
const VALID_FOLIAGE: readonly FoliageType[] = ['Evergreen', 'Deciduous'];
const VALID_MOISTURE: readonly MoistureLevel[] = ['Dry', 'Medium', 'Wet'];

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

  if (/(oak|maple|birch|dogwood|redbud|magnolia|tree|pawpaw|pine|cedar|spruce|cypress)/.test(lower)) {
    stratum = 'Tree';
    matureWidthFt = 20;
    yearOneWidthFt = 5;
    matureHeightFt = 28;
    sunMinHours = 5;
    sunMaxHours = 10;
    bloomSeason = 'Spring';
    bloomColor = '#F3EFE6';
  } else if (/(hydrangea|azalea|holly|boxwood|viburnum|shrub|bush|camellia|abelia|spirea|weigela|rhododendron|laurel)/.test(lower)) {
    stratum = 'Shrub';
    matureWidthFt = 4.5;
    yearOneWidthFt = 2;
    matureHeightFt = 4.5;
    foliage = /(holly|boxwood|camellia|rhododendron|laurel|evergreen)/.test(lower)
      ? 'Evergreen'
      : 'Deciduous';
    bloomSeason = 'Spring–Summer';
    bloomColor = '#E8DCE4';
  } else if (/(creeping|thyme|ajuga|pachysandra|sedge|carex|groundcover|vinca|mondo|liriope|juniper|clover|moss)/.test(lower)) {
    stratum = 'Groundcover';
    foliage = /(moss|thyme|ajuga|pachysandra|vinca|mondo|liriope|juniper)/.test(lower)
      ? 'Evergreen'
      : 'Deciduous';
    matureWidthFt = 1.8;
    yearOneWidthFt = 0.9;
    matureHeightFt = 0.5;
  }

  if (/(fern|hosta|shade|astilbe|hellebor|ginger|woodruff|foamflower|coral|toad)/.test(lower)) {
    sunMinHours = 1;
    sunMaxHours = 4.5;
    bloomColor = '#EAE8DC';
  } else if (/(lavender|sage|rosemary|yarrow|sedum|cone|coreopsis|bluestem|muhly|thyme)/.test(lower)) {
    sunMinHours = 6;
    sunMaxHours = 10;
    moisture = ['Dry', 'Medium'];
  } else if (/(swamp|marsh|iris|lobelia|willow|elderberry|sweetspire|clethra|cardinal)/.test(lower)) {
    moisture = ['Medium', 'Wet'];
  }

  if (/evergreen/.test(lower)) {
    foliage = 'Evergreen';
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

function findCatalogMatch(query: string): PlantSpecies | undefined {
  const q = query.trim().toLowerCase();
  if (q.length < 3) return undefined;
  return STARTER_PLANT_CATALOG.find(
    (s) =>
      s.commonName.toLowerCase() === q ||
      s.botanicalName.toLowerCase() === q ||
      s.commonName.toLowerCase().includes(q) ||
      s.botanicalName.toLowerCase().includes(q),
  );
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
  const sunMaxHours = clampNum(raw.sunMaxHours, sunMinHours, 12, Math.max(sunMinHours, fallback.sunMaxHours));
  const zoneMin = Math.round(clampNum(raw.zoneMin, 2, 11, fallback.zoneMin));
  const zoneMax = Math.round(clampNum(raw.zoneMax, zoneMin, 11, Math.max(zoneMin, fallback.zoneMax)));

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

function readStoredEndpointConfig(): Pick<PlantLookupOptions, 'endpoint' | 'apiKey' | 'model'> {
  if (typeof window === 'undefined' || typeof window.localStorage?.getItem !== 'function') {
    return {};
  }
  try {
    const raw = window.localStorage.getItem('gardenbeaver.visionConfig');
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      endpoint: typeof parsed.endpoint === 'string' ? parsed.endpoint : undefined,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : undefined,
      model: typeof parsed.model === 'string' ? parsed.model : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * Looks up horticultural specifications for a custom Plant Species.
 * Supports local OpenAI-compatible or BYOK endpoints when configured,
 * falling back cleanly to starter catalog matches and offline heuristics.
 */
export async function lookupPlantSpeciesSpecs(
  query: string,
  options: PlantLookupOptions = {},
): Promise<PlantLookupResult> {
  const trimmed = query.trim();
  const heuristic = inferOfflineHeuristic(trimmed);

  const stored = readStoredEndpointConfig();
  const provider = options.provider ?? 'auto';
  const endpoint = options.endpoint ?? stored.endpoint;
  const apiKey = options.apiKey ?? stored.apiKey;
  const model = options.model ?? stored.model ?? 'gpt-4o-mini';
  const fetchFn = options.fetchFn ?? globalThis.fetch;

  if (provider !== 'offline' && endpoint && typeof fetchFn === 'function') {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }

      const response = await fetchFn(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content:
                'Return ONLY valid JSON for a North American suburban PlantSpecies with keys: commonName, botanicalName, code (3 uppercase letters), stratum (Groundcover|Perennial|Shrub|Tree), foliage (Evergreen|Deciduous), matureWidthFt, yearOneWidthFt, matureHeightFt, sunMinHours, sunMaxHours, zoneMin, zoneMax, moisture (array of Dry|Medium|Wet), bloomSeason, bloomColor (hex), foliageColor (hex), notes.',
            },
            {
              role: 'user',
              content: `Provide horticultural specifications for: ${trimmed}`,
            },
          ],
        }),
      });

      if (response.ok) {
        const json = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = json.choices?.[0]?.message?.content ?? '';
        const cleaned = content.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const parsed = JSON.parse(cleaned) as Record<string, unknown>;
        return {
          source: 'ai-provider',
          draft: sanitizeDraft(parsed, heuristic),
        };
      }
    } catch {
      // Fall through cleanly to offline match / heuristic
      const catalogHit = findCatalogMatch(trimmed);
      if (catalogHit) {
        const { id: _id, isCustom: _c, ...rest } = catalogHit;
        void _id;
        void _c;
        return {
          source: 'catalog-match',
          draft: rest,
          warning: 'AI endpoint unreachable; loaded matching offline catalog template.',
        };
      }
      return {
        source: 'offline-heuristic',
        draft: heuristic,
        warning: 'AI endpoint unreachable; populated deterministic offline estimate.',
      };
    }
  }

  const catalogHit = findCatalogMatch(trimmed);
  if (catalogHit) {
    const { id: _id, isCustom: _c, ...rest } = catalogHit;
    void _id;
    void _c;
    return {
      source: 'catalog-match',
      draft: rest,
    };
  }

  return {
    source: 'offline-heuristic',
    draft: heuristic,
  };
}
