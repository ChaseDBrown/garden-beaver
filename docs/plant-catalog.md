# Starter Plant Species catalog

The starter catalog is `STARTER_PLANT_CATALOG` in `src/data/plantCatalog.ts`. It concatenates three arrays: the base list, `ADDITIONAL_STARTER_SPECIES`, and `ZONE_7_STARTER_SPECIES`.

## Adding Plant Species

- **Zone 7 additions** are generated. Edit the compact rows in `scripts/gen-zone7-catalog.py`, run `python3 scripts/gen-zone7-catalog.py`, and commit both files. The script is the source of truth; hand edits to `src/data/plantCatalogZone7.ts` are overwritten. It skips duplicate IDs and botanical names, drops rows outside Zone 7, and assigns unique 3-letter codes.
- **Other additions** go directly in `plantCatalog.ts`, following the `PlantSpecies` shape in `src/types/domain.ts`.
- **Selection policy**: exclude species on regional invasive lists, and keep roughly 60% eastern North American natives and 40% reliable non-invasive ornamentals. There is no native flag in the data model.
- **Vines** use the `Shrub` stratum; there is no vine stratum.
- Never write tests that assume a real species is absent from the catalog; use an invented name (e.g. `Zzyzx Oak`).

`src/data/plantCatalog.test.ts` enforces unique IDs, codes and common names, valid ranges, and the Zone 7 invariant.
