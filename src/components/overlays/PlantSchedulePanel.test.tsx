import { fireEvent, render, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { buildSpeciesMap } from '../../data/plantCatalog';
import { INITIAL_SITE_BASE } from '../../data/sampleSite';
import type { DesignScenario, ExistingFeature, SiteBase } from '../../types/domain';
import { PlantSchedulePanel } from './PlantSchedulePanel';

describe('PlantSchedulePanel', () => {
  it('renders semantic @container-responsive table markup, mulch estimate, kept exclusion note, Remove list, and triggers CSV export', () => {
    const speciesMap = buildSpeciesMap();
    const keptFeature: ExistingFeature = {
      id: 'feat-keep',
      name: 'Mature Red Maple',
      kind: 'tree',
      stratum: 'Tree',
      center: { x: 18, y: 80 },
      canopyRadiusFt: 16,
      trunkRadiusFt: 1.5,
      heightFt: 40,
      transmission: 'Full Shade',
      notes: '',
    };
    const removedFeature: ExistingFeature = {
      id: 'feat-remove',
      name: 'Overgrown Leyland Cypress',
      kind: 'tree',
      stratum: 'Tree',
      center: { x: 65, y: 30 },
      canopyRadiusFt: 8,
      trunkRadiusFt: 0.9,
      heightFt: 24,
      transmission: 'Full Shade',
      notes: '',
    };

    const site: SiteBase = {
      ...INITIAL_SITE_BASE,
      existingFeatures: [keptFeature, removedFeature],
    };

    const scenario: DesignScenario = {
      id: 'sc-test',
      name: 'Pollinator Front',
      description: '',
      featureStatuses: {
        'feat-keep': 'Keep',
        'feat-remove': 'Remove',
      },
      gardenBeds: [
        {
          id: 'bed-1',
          name: 'Front Border',
          vertices: [
            { x: 0, y: 0, smooth: false },
            { x: 12, y: 0, smooth: false },
            { x: 12, y: 10, smooth: false },
            { x: 0, y: 10, smooth: false },
          ], // 120 sq ft * 3/12 = 30 cu ft -> 1.1 cu yd, 15 bags
          cutouts: [],
          mulchType: 'Shredded Hardwood Bark',
          mulchDepthInches: 3,
          defaultSpacingMode: 'Natural Touch',
        },
      ],
      sunOverrides: [],
      plantPlacements: [
        { id: 'pl-1', bedId: 'bed-1', speciesId: 'coneflower', x: 3, y: 3 },
        { id: 'pl-2', bedId: 'bed-1', speciesId: 'coneflower', x: 6, y: 3 },
      ],
    };

    const onExportCsv = vi.fn();
    const onClose = vi.fn();
    const onOpenPlantingPlan = vi.fn();

    const { container } = render(
      <PlantSchedulePanel
        site={site}
        scenario={scenario}
        speciesMap={speciesMap}
        units="imperial"
        onExportCsv={onExportCsv}
        onOpenPlantingPlan={onOpenPlantingPlan}
        onClose={onClose}
      />,
    );

    const drawer = container.querySelector('[data-hud="schedule-drawer"]') as HTMLElement;
    expect(drawer).toBeInTheDocument();

    const region = within(drawer).getByRole('region');
    expect(region).toHaveAttribute('tabindex', '0');

    const table = within(region).getByRole('table');
    expect(table.querySelector('caption')).toBeInTheDocument();
    expect(table.querySelectorAll('thead th[scope="col"]').length).toBeGreaterThanOrEqual(7);
    const rowHeader = table.querySelector('tbody th[scope="row"]');
    expect(rowHeader).toBeInTheDocument();
    expect(rowHeader).toHaveTextContent('Purple Coneflower');
    expect(rowHeader).toHaveTextContent('Echinacea purpurea');

    // Mulch total: 30 cu ft = 1.1 cu yd, 15 bags
    expect(drawer).toHaveTextContent('1.1 cu yd');
    expect(drawer).toHaveTextContent('15 bags');

    // Kept Existing Features excluded from purchase quantities; Remove items surfaced
    expect(drawer).toHaveTextContent(/1 kept Existing Feature excluded/i);
    expect(drawer).toHaveTextContent('Overgrown Leyland Cypress');
    expect(drawer).toHaveTextContent('Remove');

    fireEvent.click(within(drawer).getByRole('button', { name: /Export CSV/i }));
    expect(onExportCsv).toHaveBeenCalledTimes(1);

    fireEvent.click(within(drawer).getByRole('button', { name: /Planting Plan/i }));
    expect(onOpenPlantingPlan).toHaveBeenCalledTimes(1);

    fireEvent.click(within(drawer).getByRole('button', { name: /Close Plant Schedule/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('formats per-bed mulch depth using formatMulchDepth in metric mode', () => {
    const speciesMap = buildSpeciesMap();
    const scenario: DesignScenario = {
      id: 'sc-metric',
      name: 'Metric Plan',
      description: '',
      featureStatuses: {},
      gardenBeds: [
        {
          id: 'bed-m1',
          name: 'Metric Bed',
          vertices: [
            { x: 0, y: 0, smooth: false },
            { x: 10, y: 0, smooth: false },
            { x: 10, y: 10, smooth: false },
            { x: 0, y: 10, smooth: false },
          ],
          cutouts: [],
          mulchType: 'Pine Bark',
          mulchDepthInches: 3,
          defaultSpacingMode: 'Natural Touch',
        },
      ],
      sunOverrides: [],
      plantPlacements: [],
    };

    const { container } = render(
      <PlantSchedulePanel
        site={INITIAL_SITE_BASE}
        scenario={scenario}
        speciesMap={speciesMap}
        units="metric"
      />,
    );

    expect(container).toHaveTextContent('7.6 cm');
    expect(container).not.toHaveTextContent('3"');
  });
});
