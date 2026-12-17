# Separate Shared Site Base From Switchable Design Scenarios

A GardenBeaver project splits the calibrated **Site Base** (survey underlay, lot lines, structures, **Obstacles**, **Slope Zones**, **Site Photos**, and location) from one or more switchable **Design Scenarios** (**Garden Beds**, **Plant Placements**, manual **Sun Map** overrides, and `Keep`/`Remove` toggles for **Existing Features**). Storing `Keep`/`Remove` decisions at the scenario level rather than mutating the **Site Base** lets homeowners compare alternate layouts—including testing how removing an existing tree changes sunlight—without duplicating or recalibrating the survey.

## Considered Options

- **Single flat layout per project**: Simpler schema, but forces users to clone entire project files to compare competing planting plans or tree-removal scenarios.
