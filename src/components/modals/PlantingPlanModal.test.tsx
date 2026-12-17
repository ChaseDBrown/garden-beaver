import { fireEvent, render, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { buildSpeciesMap } from '../../data/plantCatalog';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../../data/sampleSite';
import type { SiteBase } from '../../types/domain';
import { PlantingPlanModal } from './PlantingPlanModal';

describe('PlantingPlanModal', () => {
  it('opens a native <dialog> architectural Planting Plan with title block, North arrow, scale bar, custom obstacle contrast, kept/removed callouts, and embedded Plant Schedule', () => {
    const speciesMap = buildSpeciesMap();
    const customSite: SiteBase = {
      ...INITIAL_SITE_BASE,
      propertyName: '742 Maplewood Residence',
      obstacles: INITIAL_SITE_BASE.obstacles.map((obs, idx) =>
        idx === 0 ? { ...obs, color: '#1F2933' } : obs,
      ),
    };
    const scenario = INITIAL_SCENARIOS[1]!; // Has Overgrown Leyland Cypress marked Remove
    const onClose = vi.fn();
    const onDownloadPng = vi.fn();
    const onPrint = vi.fn();

    const { container } = render(
      <PlantingPlanModal
        isOpen={true}
        site={customSite}
        scenario={scenario}
        speciesMap={speciesMap}
        units="imperial"
        plantColorMode="stratum"
        onClose={onClose}
        onDownloadPng={onDownloadPng}
        onPrint={onPrint}
      />,
    );

    const dialog = container.querySelector('dialog') as HTMLDialogElement;
    expect(dialog).toBeInTheDocument();
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.getAttribute('closedby')).toBe('any');

    // Property title block & metadata
    expect(within(dialog).getByRole('heading', { level: 1 })).toHaveTextContent(/Planting Plan/i);
    expect(within(dialog).getByText('742 Maplewood Residence')).toBeInTheDocument();
    expect(within(dialog).getByText(scenario.name)).toBeInTheDocument();
    expect(within(dialog).getByText(/Zone 8a/i)).toBeInTheDocument();

    // Architectural SVG with Scale Bar, North Arrow, adaptive obstacle label contrast, and callouts
    const planSvg = dialog.querySelector('svg[data-canvas="planting-plan-svg"]') as SVGSVGElement;
    expect(planSvg).toBeInTheDocument();
    expect(planSvg.querySelector('[data-annotation="scale-bar"]')).toBeInTheDocument();
    expect(planSvg.querySelector('[data-annotation="north-arrow"]')).toBeInTheDocument();

    // Custom dark charcoal obstacle (#1F2933) uses white adaptive contrast text
    const houseLabel = within(planSvg as unknown as HTMLElement).getByText(
      'Main Residence (2-Story)',
    );
    expect(houseLabel).toHaveAttribute('fill', '#ffffff');

    // Kept and Removed Existing Feature callouts
    expect(planSvg.querySelectorAll('[data-callout="keep"]').length).toBeGreaterThanOrEqual(1);
    expect(planSvg.querySelectorAll('[data-callout="remove"]').length).toBeGreaterThanOrEqual(1);

    // Mature color-coded plant symbols
    expect(planSvg.querySelectorAll('[data-plan-plant]').length).toBe(
      scenario.plantPlacements.length,
    );

    // Embedded Plant Schedule table
    const table = within(dialog).getByRole('table');
    expect(table).toBeInTheDocument();
    expect(within(dialog).getAllByText(/Overgrown Leyland Cypress/i).length).toBeGreaterThanOrEqual(2);

    // PNG & Print actions
    fireEvent.click(within(dialog).getByRole('button', { name: /Download PNG/i }));
    expect(onDownloadPng).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog).getByRole('button', { name: /Print \/ Save PDF/i }));
    expect(onPrint).toHaveBeenCalledTimes(1);

    // Close button closes dialog
    fireEvent.click(within(dialog).getByRole('button', { name: /Close Planting Plan/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
