# Hybrid 2.5D Shadow Engine With Manual Overrides

GardenBeaver computes the **Sun Map** on a flat ground plane using geographic coordinates, compass North, and 2.5D **Obstacles** (buildings and fences as extruded heights; trees as canopies with `Full Shade` or `Dappled` transmission), defaulting to a Growing-Season Average (May–September) with a month/solstice scrubber, while allowing the user to paint manual sun-hour overrides on top. Slopes are modeled separately as qualitative **Slope Zones** rather than a tilted 3D terrain mesh, keeping obstacle entry fast and deferring full 3D topography to a later phase without blocking accurate daily sun-hour calculations.

## Considered Options

- **Painted sun zones only**: Simpler to build, but forces homeowners to guess sun hours across every corner of their yard.
- **Full 3D roof and terrain mesh simulation**: Higher theoretical accuracy on steep hillsides, but requires detailed contour surveying and 3D modeling out of scope for v1.
