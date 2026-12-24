# Pluggable Local and BYOK Vision Extraction With Site Review

First-pass extraction of geometry, scale, compass North, location, obstacle heights, slopes, and existing plantings (trees, shrubs, perennials, and beds) from **Property Surveys** and **Site Photos** runs behind a provider-agnostic vision adapter supporting both Bring-Your-Own-Key (BYOK) cloud multimodal APIs and local OpenAI-compatible VLM servers (e.g., GGUF models served via Unsloth/`llama.cpp`/Ollama), plus a deterministic fixture provider for offline testing and prototyping. A lightweight local companion proxy bundled with the local app server forwards vision requests to avoid browser CORS restrictions across local and cloud providers while keeping everything on the user's machine. Because vision extraction on messy surveys and photos is probabilistic, every extraction passes through an interactive **Site Review** overlaid on the original survey before becoming the editable site model.

## Considered Options

- **Hosted SaaS extraction backend**: Simplifies key handling, but violates the local-first single-user deployment model and adds cloud infrastructure costs.
- **Cloud-only BYOK**: Locks out privacy-conscious or zero-API-cost local VLM workflows.
- **Manual tracing only**: Avoids AI complexity, but forces tedious cleanup of dense, cluttered property surveys.

## Consequences

- The companion proxy is a Vite dev/preview middleware. Static hosts (e.g. GitHub Pages) have no `/api/vision/*` routes, so survey/photo vision extraction is unavailable on hosted builds. Custom **Plant Species** lookup checks exact matches in the local plant library first (saved custom **Plant Species**, `STARTER_PLANT_CATALOG`, then lazy-loaded horticultural index) with an optional **"Lookup with AI instead"** override when an AI provider is configured; otherwise it falls through AI (proxy or direct browser fetch for CORS-capable BYOK providers), weaker local substring/parent-species matches, keyless Wikipedia & Wikidata lookup, and deterministic offline heuristics.
