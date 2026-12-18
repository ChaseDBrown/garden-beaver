# GardenBeaver Coding Standards

Review-time judgement calls and domain invariants not covered by ESLint or TypeScript.

- **Companion proxy security (`vite-plugin-vision-proxy.ts`)**: Restrict `local-openai` upstream targets to loopback hosts (`localhost`, `127.0.0.1`, `::1`, `[::1]`) unless explicitly overridden via environment variable (`GARDENBEAVER_ALLOW_REMOTE_LOCAL_VLM=1`), and reject oversized JSON request bodies with HTTP `413` without buffering.
- **Archive import safety (`src/services/projectArchive.ts`)**: Enforce entry-count and uncompressed-byte caps on `.gardenbeaver` ZIP imports, verify every asset path starts with `assets/` with `Object.hasOwn` and no traversal segments, and validate `project.json` manifests with Zod.
- **Site Base immutability**: Mutate `SiteBase` only inside **Site Review**. Scenario-level what-if adjustments (such as `Keep`/`Remove` states and height overrides in **Sun & Beds**) live on `DesignScenario`.
- **Unassigned plant placements**: Store `''` for `PlantPlacement.bedId` when placed or dragged outside all **Garden Beds**, and preserve outside-bed placements when deleting a bed.
- **Sun-band contracts**: Keep sun-band cutoffs aligned with `src/engine/solarEngine.ts` (`<3h`, `3–4h`, `4–6h`, `6+h`).
- **Vision extraction budget (`src/services/visionExtraction.ts`, `src/services/visionProviders.ts`)**: Prefer deterministic geometry and PDF vector post-processing over adding extra vision API calls; gate optional refinement passes to `local-openai` models unless explicitly approved.
- **Canvas render & solar boundaries**: Key base **Sun Map** memoization through `buildBaseSolarInputKey` with `sunOverrides` layered separately via `applySunOverrides`, route pointer-move telemetry through `cursorStore` (never `App` state), avoid per-item SVG filter effects such as `feDropShadow`, and reuse `src/components/canvas/handleStyles.ts` and `HandleMarks.tsx` for interactive canvas handles.
