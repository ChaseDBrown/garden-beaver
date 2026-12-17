# Normalized Vision Coordinates, Payload Downscaling, and Image Orientation

When extracting **Site Base** geometry from a **Property Survey** and supporting **Site Photos**, vision models operate in normalized `0..1000` image coordinates (`coordinateSpace: "normalized-1000"`) with survey pixel dimensions supplied as context, and deterministic client-side code converts extracted coordinates to real-world feet via the extracted calibration span (or declared lot width) while locking the survey underlay aspect ratio. Immediately after extraction completes, **Site Review** switches to the `Extracted Site Base` comparison view and fits the viewport so the original survey image does not linger in the corner, while `Overlay` and `Original Survey` remain one click away. Before transmission, client-side payload preparation shrinks **Site Photos** first and the **Property Survey** only if needed to stay below the companion proxy's 25 MiB JSON limit without altering full-resolution originals in IndexedDB, and EXIF `Orientation` tags (2–8) are baked upright on upload after GPS and compass metadata are parsed.

## Considered Options

- **Asking VLMs for raw real-world feet directly**: Models frequently output pixel or arbitrary 0–1000 numbers anyway, causing dramatic scale mismatches and misplaced **Property Survey** underlays.
- **Compressing images permanently on upload or adding cloud Files API uploads**: Permanent downscaling degrades manual survey tracing and `.gardenbeaver` archives, while cloud Files APIs break the provider-agnostic local proxy contract in ADR-0003.
- **Leaving `Overlay` active after extraction**: Keeps the raw survey visible over cleaned vectors, which users mistake for a leftover unpositioned image when inspection is not active.
