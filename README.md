# GardenBeaver

A local-first suburban landscaping and **Garden Bed** design application that turns **Property Surveys** and **Site Photos** into scaled, sunlight-aware **Planting Plans**.

## What It Does

- **Site Review & geometry**: Upload **Property Surveys** (PNG, JPEG, WebP, or PDF) and **Site Photos** (with EXIF GPS and compass heading parsing), calibrate real-world scale and compass North over a continuous vector **Coordinate Grid** with optional snapping, and edit lot boundaries, structures, **Obstacles**, **Slope Zones**, and **Existing Features**. First-time visitors can explore the sample property or jump into a 4-step Spotlight Quick Tour from the Welcome card (re-openable from the left rail). Completing **Site Review** locks the **Site Base** as muted monochrome wireframes when switching to **Sun & Beds** and **Planting**.
- **Sun Map & Garden Beds**: Hybrid 2.5D shadow model combining geographic coordinates, compass North, extruded buildings and fences, and tree canopies (`Full Shade` or `Dappled`) across a growing-season average or monthly/solstice timeframes (April–October and June solstice). Display daily sun hours continuously or in discrete sun bands (`<3h`, `3–4h`, `4–6h`, `6+h`), paint manual **Sun Map** overrides, and draw curved or freeform polygonal **Garden Beds**.
- **Planting & spacing**: Browse 144 bundled **Plant Species** or add, edit, and delete custom entries (auto-filled via AI, starter catalog matching, keyless iNaturalist & Wikipedia lookup, or offline heuristics), organize by **Vertical Stratum** (`Groundcover`, `Perennial`, `Shrub`, `Tree`), color-code by stratum, bloom, or sun, toggle Year 1 vs. mature canopy previews, inspect **Canopy Sun Exposure**, and catch soft **Clearance Violation** warnings under `Strict`, `Natural Touch`, or `Massing Drift` **Spacing Modes** (with per-placement **Minimal Clearance** overrides).
- **Design Scenarios**: Compare multiple switchable **Design Scenarios** sharing one immutable **Site Base**, with per-scenario **Garden Beds**, **Plant Placements**, manual **Sun Map** overrides, and `Keep`/`Remove` toggles for **Existing Features**.
- **Exports & local persistence**: Persist projects in browser IndexedDB (`garden-beaver-db`), export/import portable `.gardenbeaver` ZIP archives (Zod-validated with entry-count and byte caps), export CSV **Plant Schedules** (including per-bed mulch estimates), export PNG or Print/Save PDF **Planting Plans**, and switch between imperial and metric units.

## Tech Stack

- **UI & State**: React 19, TypeScript 5.8, custom Botanical Atlas CSS tokens (`Fraunces`, `Plus Jakarta Sans`, `JetBrains Mono`), `lucide-react`
- **Build & Dev Server**: Vite 6 (`@vitejs/plugin-react` + bundled companion vision proxy middleware)
- **Parsing, Validation & Packaging**: `pdfjs-dist` (PDF surveys), `exifr` (photo EXIF/GPS), `fflate` (`.gardenbeaver` ZIP archives), `zod` 4
- **Testing & Linting**: Vitest, React Testing Library, `jsdom`, `fake-indexeddb`, Playwright (Chromium), ESLint 9, and a custom glossary check script

## Quick Start

### Prerequisites

- Node.js 22+ (matches CI) and npm

### Install, Run, and Build

```bash
# Install dependencies
npm ci

# Start the Vite dev server (http://localhost:5173) with the companion vision proxy
npm run dev

# Build the production bundle to dist/
npm run build

# Preview the production build (http://localhost:4173) with the companion vision proxy
npm run preview
```

### Vision Extraction & Companion Proxy

First-pass extraction from **Property Surveys** and **Site Photos**, as well as custom **Plant Species** lookup, runs behind a provider-agnostic adapter with three modes:

- `offline-fixture`: Deterministic fixture extraction for offline testing and prototyping.
- `local-openai`: Local OpenAI-compatible VLM server (such as `llama.cpp`, Ollama, or Unsloth). Upstream URLs are restricted to loopback hosts (`localhost`, `127.0.0.1`, `::1`, `[::1]`) unless `GARDENBEAVER_ALLOW_REMOTE_LOCAL_VLM=1` is set.
- `byok`: Bring-Your-Own-Key cloud multimodal APIs (`gemini`, `openai`, `anthropic`).

To avoid browser CORS restrictions while keeping everything on your machine, [vite-plugin-vision-proxy.ts](vite-plugin-vision-proxy.ts) mounts `/api/vision/extract`, `/api/vision/test`, and `/api/vision/plant-lookup` (25 MiB default JSON body limit, returning HTTP `413` if exceeded) on both `vite` (`npm run dev`) and `vite preview` (`npm run preview`).

> [!NOTE]
> Serving the raw `dist/` directory with a plain static file server instead of `npm run preview` (or an equivalent reverse proxy) disables the `/api/vision/*` endpoints. Vision settings and BYOK API keys are stored locally in browser `localStorage` (`gardenbeaver.visionSettings.v1`); there is no GardenBeaver-hosted backend. For custom **Plant Species** `Auto-Fill Specs`, static builds fall back through direct browser fetch for CORS-capable `byok` providers, Starter Catalog matching, keyless **iNaturalist & Wikipedia** lookup, and deterministic offline botanical heuristics.

## Testing & Verification

```bash
# Run typecheck, ESLint, glossary check, and Vitest unit/workflow tests
npm run check

# Individual checks
npm run typecheck      # tsc --noEmit + tsconfig.e2e.json
npm run lint           # ESLint across the repository
npm run lint:css       # Duplicate CSS selector check
npm run lint:glossary  # Verify src/ and e2e/ against GLOSSARY.md
npm run test           # Vitest suite
```

To run the Playwright E2E and HUD layout collision suite:

```bash
# First-time Chromium install
npx playwright install --with-deps chromium

# Run Playwright suite against the Vite dev server on 127.0.0.1:4173
npm run test:ui
```

Playwright uses bundled Chromium or auto-detected system Chrome/Chromium (override with `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`). Locally, Chromium's crashpad handler may require running outside a restricted sandbox.

## Project Layout & Core Modules

```text
src/
  state/        # ProjectModel (pure reduceProjectState + selectors) & thin useProjectState hook
  engine/       # Geometry, calibration, 2.5D solar engine, placement, schedule, & canvasInteraction
  hooks/        # useCanvasInteraction (drag, Sun Map brush, hover, Escape, viewport) & useAssetUrls
  services/     # ProjectStorage, AppPrefs, SiteIngestion, ProviderTransport, OfflineFixtures, PDF/PNG exports
  components/   # Full-bleed canvas layers, HUD overlays, inspectors, and modals
  data/         # 144 bundled Plant Species and sample property fixture
  types/        # Canonical TypeScript domain contracts
  constants/    # Shared storage keys, quick-tour steps, and constants
e2e/            # Playwright E2E workflows and HUD collision guardrails
scripts/        # Check runner (check.mjs), glossary, CSS duplicate, and dist path checks
docs/           # Architecture Decision Records (docs/adr/) and agent guides (docs/agents/)
vite-plugin-vision-proxy.ts  # Local companion proxy for /api/vision/*
```

### Deepened Module Seams

- **`ProjectModel`** ([src/state/projectModel.ts](src/state/projectModel.ts)): Pure in-process `reduceProjectState(state, action)` and selectors consumed via `dispatch` from [useProjectState.ts](src/state/useProjectState.ts).
- **`ProjectStorage`** ([src/services/projectStorage.ts](src/services/projectStorage.ts)): Unified IndexedDB/in-memory persistence, asset blob/URL lifecycle, and Zod-validated `.gardenbeaver` ZIP archive round-trips.
- **`AppPrefs` & `ProviderTransport`** ([src/services/appPrefs.ts](src/services/appPrefs.ts), [src/services/providerTransport.ts](src/services/providerTransport.ts)): Consolidated `localStorage` preferences over a `StorageLike` adapter, plus pure HTTP wire-formatting shared by `SiteIngestion`, `plantLookup.ts`, and `vite-plugin-vision-proxy.ts`.
- **`SiteIngestion`** ([src/services/siteIngestion.ts](src/services/siteIngestion.ts)): Survey/PDF upload, EXIF/GPS photo ingestion, two-pass locate-and-crop vision extraction, CAD snapping, and photo analysis returning pure patches for `ProjectModel`.
- **`CanvasInteraction`** ([src/engine/canvasInteraction.ts](src/engine/canvasInteraction.ts), [src/hooks/useCanvasInteraction.ts](src/hooks/useCanvasInteraction.ts)): Unified drag, **Sun Map** brush, hover/cursor telemetry (`cursorStore`), **Coordinate Grid** snap, `Escape` cancellation, and viewport pan/zoom.

## Repository Setup & Documentation

- **Local git hook**: Enable the pre-push guard on fresh clones:
  ```bash
  git config core.hooksPath .githooks
  ```
- **Protected `main` workflow**: Direct pushes to `main` are forbidden; all changes go through a feature branch and pull request. CI runs `npm run check`, `npm run build`, and `npm run test:ui` on ready-for-review PRs targeting `main`.
- **SHA-256 Git repository**: This repository uses `--object-format=sha256`. CI initializes and fetches with `--object-format=sha256` directly instead of `actions/checkout@v4`.
- **Domain & architecture docs**:
  - [GLOSSARY.md](GLOSSARY.md) — Canonical domain vocabulary and avoided synonyms
  - [docs/adr/](docs/adr/) — Architecture Decision Records
  - [CODING_STANDARDS.md](CODING_STANDARDS.md) — Security and domain invariants for code review
  - [AGENTS.md](AGENTS.md) — Agent workflow rules and issue-tracker references
  - Branch `prototype/phase-1` archives the Phase 1 throwaway prototype for visual and interaction reference only.

## License

Copyright (C) 2026 Chase D. Brown

GardenBeaver is licensed under the GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`). See [LICENSE](LICENSE) for the full license text.
