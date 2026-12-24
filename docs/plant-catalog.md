# Starter Plant Species catalog

The starter catalog is `STARTER_PLANT_CATALOG` in `src/data/plantCatalog.ts`. It combines four arrays—the base list, `ADDITIONAL_STARTER_SPECIES`, `ZONE_7_STARTER_SPECIES`, and `ORNAMENTAL_CULTIVARS`—and sorts them by **Vertical Stratum** (`Groundcover` → `Perennial` → `Shrub` → `Tree`) and alphabetically by `commonName` (A–Z, case-insensitive) within each stratum.

## Adding Plant Species

- **Ornamental cultivar additions** are generated. Edit the compact rows in `scripts/gen-ornamental-cultivars.py`, run `python3 scripts/gen-ornamental-cultivars.py`, and commit both files. The script is the source of truth; hand edits to `src/data/plantCatalogOrnamentals.ts` are overwritten. It deduplicates IDs, codes, common names, and exact `botanicalName|commonName` pairs against both `plantCatalog.ts` and `plantCatalogZone7.ts`, drops rows outside Zone 7, assigns unique 3-letter codes (with a full-alphabet fallback), and sorts by stratum then `commonName`.
- **Zone 7 additions** are generated. Edit the compact rows in `scripts/gen-zone7-catalog.py`, run `python3 scripts/gen-zone7-catalog.py`, and commit both files. The script is the source of truth; hand edits to `src/data/plantCatalogZone7.ts` are overwritten. It skips duplicate IDs and botanical names, drops rows outside Zone 7, and assigns unique 3-letter codes.
- **Other additions** go directly in `plantCatalog.ts`, following the `PlantSpecies` shape in `src/types/domain.ts`.
- **Selection policy**: strictly exclude species on regional invasive lists (including invasive-prone ornamentals such as barberry, Callery pear, English ivy, privet, *Nandina domestica*, and *Miscanthus sinensis*). The base and `ZONE_7_STARTER_SPECIES` lists target roughly 60% eastern North American natives and 40% reliable non-invasive ornamentals; `ORNAMENTAL_CULTIVARS` expands coverage with named, Zone 7-hardy, non-invasive ornamental cultivars (`≥200` per **Vertical Stratum**), with cultivar epithets in single quotes in both `commonName` and `botanicalName`. There is no native flag in the data model.
- **Shared generator helper**: `scripts/catalog_common.py` holds the shared slug, 3-letter code, formatting, deduplication, and `--check` logic for both Python generators. Pass `--check` to verify a generated `.ts` file matches its script (`scripts/check.mjs` runs both checks automatically).
- **Vines** use the `Shrub` stratum; there is no vine stratum.
- **Test selectors**: use exact strings (`name: 'Place Eastern Redbud', exact: true` in Playwright or exact string in Testing Library) when targeting a straight species button, since cultivar siblings share the same prefix.
- Never write tests that assume a real species is absent from the catalog; use an invented name (e.g. `Zzyzx Oak`).
- When a test needs an exact catalog match, import from `STARTER_PLANT_CATALOG` rather than hardcoding a real common name string (straight species may only exist as cultivar entries).

`src/data/plantCatalog.test.ts` enforces unique IDs, codes and common names, valid ranges, the Zone 7 invariant, the ≥200-per-stratum ornamental cultivar counts, the `STRATUM_ORDER` + alphabetical `commonName` ordering, and banned invasive-taxa exclusions (with documented legacy exemptions).
