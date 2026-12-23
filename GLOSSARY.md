# GardenBeaver

A suburban landscaping and garden bed design application that turns property surveys and site photos into scaled, sunlight-aware planting plans.

## Language

**Property Survey**:
An uploaded overhead plat, architectural drawing, or aerial image of a property that serves as the spatial baseline for a design.
_Avoid_: Blueprint, background image, scan, map

**Site Photo**:
A ground-level photograph of the property showing slopes, sunlight, existing landscaping, or physical features.
_Avoid_: Reference image, attachment, snapshot

**Coordinate Grid**:
A calibrated real-world measurement grid overlaid on the property canvas for scale reference and optional snapping.
_Avoid_: Tile grid, voxel grid, pixel grid

**Garden Bed**:
A freeform or curved polygonal planting area on the property canvas where plants can be placed.
_Avoid_: Flower bed, plot, planting zone, cell group

**Sun Map**:
A property-wide spatial representation of estimated daily sunlight hours computed from solar geometry and obstacle shadows, with optional manual overrides.
_Avoid_: Light layer, shade mask, heatmap

**Planting Plan**:
An annotated 2D overhead layout of garden beds, structures, and placed plants ready for export or printing.
_Avoid_: Final design, diagram, schematic

**Plant Schedule**:
A structured summary of all placed plants in a design—including species, quantities, spacing, and sunlight notes—used for purchasing and installation.
_Avoid_: Shopping list, bill of materials, plant list

**Site Review**:
The initial setup and verification step after survey and photo analysis where extracted geometry, real-world scale, compass North, and location are inspected and adjusted against the original **Property Survey**; de-emphasized once completed.
_Avoid_: Import review, calibration screen, onboarding, AI review

**Obstacle**:
A physical structure or existing landscape feature—such as a building, fence, or mature tree—that casts shadows on the **Sun Map** and defines clearance boundaries.
_Avoid_: Blocker, prop, shadow caster

**Slope Zone**:
An annotated region of the property capturing grade direction, qualitative steepness (`Flat`, `Gentle`, `Moderate`, `Steep`), and drainage (`Dry`, `Average`, `Wet`).
_Avoid_: Terrain patch, elevation zone, grade polygon

**Vertical Stratum**:
A plant height tier (`Groundcover`, `Perennial`, `Shrub`, `Tree`) used to distinguish understory plantings from overhead canopies.
_Avoid_: Height layer, canopy level, tier

**Spacing Mode**:
A rule governing how closely adjacent plants in competing **Vertical Strata** may sit—`Strict` (gap maintained), `Natural Touch` (canopies meet), or `Massing Drift` (intentional slight overlap)—with each mode defining default **Minimal Clearance** and **Ideal Clearance** thresholds that an explicit per-placement **Canopy Gap / Overlap** override supersedes.
_Avoid_: Density setting, packing mode, overlap rule

**Clearance Violation**:
A non-blocking diagnostic indicating that a placed plant's mature canopy (or, for `Tree` placements against hardscape, its trunk/root flare) encroaches on a structure, hardscape, property boundary, or neighboring plant, or that a non-`Tree` placement sits outside a **Garden Bed**: a `warning` when below minimal clearance or an active buffer (unless suppressed with `allowOverhang`), and an `info`-only notice when between minimal and ideal clearance.
_Avoid_: Collision error, placement block, conflict

**Plant Species**:
A catalog entry—bundled or custom—defining a plant's mature dimensions, Year 1 size, daily sun-hour range, **Vertical Stratum**, foliage type, hardiness zones, moisture preference, and bloom characteristics.
_Avoid_: Plant type, catalog item, variety record

**Plant Placement**:
A specific instance of a **Plant Species** positioned at a real-world coordinate inside a **Garden Bed** (or in open lawn for `Tree` placements), with optional per-placement **Spacing Mode**, **Canopy Gap / Overlap** (`minClearanceFt`), and `allowOverhang` overrides.
_Avoid_: Plant node, marker, instance

**Site Base**:
The calibrated physical reality of a property—survey underlay, lot boundaries, structures, **Obstacles**, **Slope Zones**, **Site Photos**, compass North, and location—shared across all scenarios in a project.
_Avoid_: Base map, master layer, site data

**Design Scenario**:
An editable landscaping layout built on top of a **Site Base**, holding its own **Garden Beds**, **Plant Placements**, manual **Sun Map** overrides, and `Keep`/`Remove` states for **Existing Features**.
_Avoid_: Variant, draft, version, layout option

**Existing Feature**:
A pre-existing tree, shrub, perennial, or bed identified from the **Property Survey** or **Site Photos** (carrying its **Vertical Stratum** and approximate dimensions) that can be toggled between `Keep` and `Remove` per **Design Scenario**.
_Avoid_: Old plant, legacy obstacle, original feature

**Canopy Sun Exposure**:
The average daily direct sun hours across a placed plant's mature canopy footprint, paired with a mixed-sun indicator when the canopy spans multiple horticultural sun bands.
_Avoid_: Point sunlight, sun score
