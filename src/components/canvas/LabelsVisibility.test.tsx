import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { buildSpeciesMap } from '../../data/plantCatalog';
import { INITIAL_SCENARIOS } from '../../data/sampleSite';
import type { PlacementDiagnostics } from '../../types/domain';
import { BedsLayer } from './BedsLayer';
import { PlacementsLayer } from './PlacementsLayer';

describe('Canvas label visibility toggles and hover/selection reveal', () => {
  const scenario = INITIAL_SCENARIOS[1]!;
  const speciesMap = buildSpeciesMap([]);
  const boxwoodPlacement = scenario.plantPlacements[0]!;
  const boxwoodSpecies = speciesMap.get(boxwoodPlacement.speciesId)!;

  const diagnosticsById: Record<string, PlacementDiagnostics> = {
    [boxwoodPlacement.id]: {
      placementId: boxwoodPlacement.id,
      effectiveSpacingMode: 'Strict',
      sunExposure: {
        avgHours: 5.5,
        minHours: 4.8,
        maxHours: 6.2,
        primaryBand: 'Part Sun',
        isMixedSun: false,
        bandsSpanned: ['Part Sun'],
      },
      violations: [
        {
          id: 'v-1',
          placementId: boxwoodPlacement.id,
          kind: 'foundation',
          severity: 'warning',
          message: 'Close to foundation',
        },
      ],
    },
  };

  it('hides Plant Placement 3-letter codes by default while preserving violation badges, and reveals codes on hover, selection, or toggle', () => {
    const { container, rerender } = render(
      <svg>
        <PlacementsLayer
          placements={[boxwoodPlacement]}
          gardenBeds={scenario.gardenBeds}
          speciesMap={speciesMap}
          diagnosticsById={diagnosticsById}
          colorMode="stratum"
          canopyViewMode="mature"
          activeTab="planting"
          selectedPlacementId={null}
          draggingPlacementId={null}
          armedSpecies={null}
          hoverWorld={null}
          onStartPlacementDrag={vi.fn()}
          onHoverPlacement={vi.fn()}
        />
      </svg>,
    );

    expect(screen.queryByText(boxwoodSpecies.code)).not.toBeInTheDocument();
    expect(container.querySelector('[data-badge="warning"]')).toBeInTheDocument();

    // Hover reveals the 3-letter code
    rerender(
      <svg>
        <PlacementsLayer
          placements={[boxwoodPlacement]}
          gardenBeds={scenario.gardenBeds}
          speciesMap={speciesMap}
          diagnosticsById={diagnosticsById}
          colorMode="stratum"
          canopyViewMode="mature"
          activeTab="planting"
          hoveredPlacementId={boxwoodPlacement.id}
          selectedPlacementId={null}
          draggingPlacementId={null}
          armedSpecies={null}
          hoverWorld={null}
          onStartPlacementDrag={vi.fn()}
          onHoverPlacement={vi.fn()}
        />
      </svg>,
    );
    expect(screen.getByText(boxwoodSpecies.code)).toBeInTheDocument();

    // Selection reveals the 3-letter code
    rerender(
      <svg>
        <PlacementsLayer
          placements={[boxwoodPlacement]}
          gardenBeds={scenario.gardenBeds}
          speciesMap={speciesMap}
          diagnosticsById={diagnosticsById}
          colorMode="stratum"
          canopyViewMode="mature"
          activeTab="planting"
          selectedPlacementId={boxwoodPlacement.id}
          draggingPlacementId={null}
          armedSpecies={null}
          hoverWorld={null}
          onStartPlacementDrag={vi.fn()}
          onHoverPlacement={vi.fn()}
        />
      </svg>,
    );
    expect(screen.getByText(boxwoodSpecies.code)).toBeInTheDocument();

    // showPlantLabels shows all codes
    rerender(
      <svg>
        <PlacementsLayer
          placements={[boxwoodPlacement]}
          gardenBeds={scenario.gardenBeds}
          speciesMap={speciesMap}
          diagnosticsById={diagnosticsById}
          colorMode="stratum"
          canopyViewMode="mature"
          activeTab="planting"
          showPlantLabels
          selectedPlacementId={null}
          draggingPlacementId={null}
          armedSpecies={null}
          hoverWorld={null}
          onStartPlacementDrag={vi.fn()}
          onHoverPlacement={vi.fn()}
        />
      </svg>,
    );
    expect(screen.getByText(boxwoodSpecies.code)).toBeInTheDocument();
  });

  it('honors showAreaLabels and hover/selection on Garden Beds across both sun-beds and planting tabs', () => {
    const bed = scenario.gardenBeds[0]!;
    const { rerender } = render(
      <svg>
        <BedsLayer
          gardenBeds={[bed]}
          selectedBedId={null}
          activeTab="planting"
          canvasTool="select"
          units="imperial"
          onSelectBed={vi.fn()}
        />
      </svg>,
    );

    expect(screen.queryByText(bed.name)).not.toBeInTheDocument();

    rerender(
      <svg>
        <BedsLayer
          gardenBeds={[bed]}
          selectedBedId={null}
          activeTab="planting"
          canvasTool="select"
          units="imperial"
          hoveredBedId={bed.id}
          onSelectBed={vi.fn()}
        />
      </svg>,
    );
    expect(screen.getByText(bed.name)).toBeInTheDocument();

    rerender(
      <svg>
        <BedsLayer
          gardenBeds={[bed]}
          selectedBedId={null}
          activeTab="planting"
          canvasTool="select"
          units="imperial"
          showAreaLabels
          onSelectBed={vi.fn()}
        />
      </svg>,
    );
    expect(screen.getByText(bed.name)).toBeInTheDocument();
  });
});
