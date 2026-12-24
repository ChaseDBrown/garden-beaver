import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import App from './App';
import { projectStorage } from './services/projectStorage';

describe('Planting Mode Workflow: Catalog, Placement, Inspection & Validation', () => {
  beforeEach(async () => {
    await projectStorage.clear();
  });

  async function createCustomSpecies(
    container: HTMLElement,
    commonName: string,
    code: string,
  ): Promise<HTMLDialogElement> {
    fireEvent.click(screen.getByRole('button', { name: /Add Plant/i }));
    const catalogPopup = container.querySelector('[data-hud="catalog-popup"]') as HTMLElement;
    fireEvent.click(within(catalogPopup).getByRole('button', { name: /^Custom$/i }));

    const dialog = container.querySelector('dialog') as HTMLDialogElement;
    fireEvent.change(within(dialog).getByLabelText(/Common Name/i), {
      target: { value: commonName },
    });
    fireEvent.change(within(dialog).getByLabelText(/Botanical Name/i), {
      target: { value: 'Sambucus canadensis' },
    });
    fireEvent.change(within(dialog).getByLabelText(/3-Letter Code/i), {
      target: { value: code },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Save Plant Species/i }));

    await waitFor(() => expect(dialog.hasAttribute('open')).toBe(false));
    return dialog;
  }

  it('switches to Planting mode with color-legend, status-pill, and Layer/Bloom/Sun color switching', () => {
    const { container } = render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Plants/i }));

    const legend = container.querySelector('[data-hud="color-legend"]') as HTMLElement;
    expect(legend).toBeInTheDocument();
    expect(within(legend).getByText(/Existing \(Fixed\)/i)).toBeInTheDocument();
    expect(within(legend).getByRole('button', { name: 'Layer' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const statusPill = container.querySelector('[data-hud="status-pill"]');
    expect(statusPill).toBeInTheDocument();

    // Placements layer renders starter plants
    const placementsLayer = container.querySelector('[data-layer="plant-placements"]');
    expect(placementsLayer).toBeInTheDocument();
    expect(placementsLayer!.querySelectorAll('[data-placement-id]').length).toBeGreaterThanOrEqual(
      15,
    );

    // Switch color modes: Layer -> Sun -> Bloom
    fireEvent.click(within(legend).getByRole('button', { name: 'Sun' }));
    expect(within(legend).getByText(/Shade \(<3h\)/i)).toBeInTheDocument();
    expect(within(legend).getByText(/Full Sun \(6\+h\)/i)).toBeInTheDocument();

    fireEvent.click(within(legend).getByRole('button', { name: 'Bloom' }));
    expect(within(legend).getByText(/Bloom season color/i)).toBeInTheDocument();
  });

  it('searches/filters Add Plant catalog, hides status-pill when open, arms a species, previews ghost, and places on click', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Plants/i }));

    expect(container.querySelector('[data-hud="status-pill"]')).toBeInTheDocument();

    // Open Add Plant catalog pop-up -> status-pill must hide per HUD No-Overlap Contract
    fireEvent.click(screen.getByRole('button', { name: /Add Plant/i }));
    const catalogPopup = container.querySelector('[data-hud="catalog-popup"]') as HTMLElement;
    expect(catalogPopup).toBeInTheDocument();
    expect(container.querySelector('[data-hud="status-pill"]')).not.toBeInTheDocument();

    // Filter by search & stratum
    const searchInput = within(catalogPopup).getByLabelText(/Search Plant Species/i);
    fireEvent.change(searchInput, { target: { value: 'Eastern Redbud' } });
    expect(within(catalogPopup).getByText('Eastern Redbud')).toBeInTheDocument();

    // Arm Eastern Redbud
    fireEvent.click(within(catalogPopup).getByRole('button', { name: 'Place Eastern Redbud' }));
    const armedPill = container.querySelector('[data-hud="armed-pill"]') as HTMLElement;
    expect(armedPill).toBeInTheDocument();
    expect(within(armedPill).getByText(/Eastern Redbud/i)).toBeInTheDocument();

    // Hover canvas shows live Canopy Sun Exposure ghost preview
    const svg = container.querySelector('svg[data-canvas="site-svg"]')!;
    fireEvent.pointerMove(svg, { clientX: 300, clientY: 300 });
    expect(container.querySelector('[data-layer="armed-plant-ghost"]')).toBeInTheDocument();

    // Click canvas places the new PlantPlacement and opens Plant Inspector
    const beforeCount = container.querySelectorAll('[data-placement-id]').length;
    fireEvent.pointerDown(svg, { clientX: 300, clientY: 300, button: 0 });
    fireEvent.pointerUp(svg);

    expect(container.querySelectorAll('[data-placement-id]').length).toBe(beforeCount + 1);
    const inspector = container.querySelector('[data-hud="inspector-popup"]') as HTMLElement;
    expect(inspector).toBeInTheDocument();
    expect(within(inspector).getByText('Eastern Redbud')).toBeInTheDocument();

    // Disarm via Done button
    fireEvent.click(within(armedPill).getByRole('button', { name: /Done/i }));
    expect(container.querySelector('[data-hud="armed-pill"]')).not.toBeInTheDocument();
  });

  it('creates a Custom Plant via native <dialog> modal and surfaces it in the catalog', async () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Plants/i }));
    fireEvent.click(screen.getByRole('button', { name: /Add Plant/i }));

    const catalogPopup = container.querySelector('[data-hud="catalog-popup"]') as HTMLElement;
    fireEvent.click(within(catalogPopup).getByRole('button', { name: /^Custom$/i }));

    const dialog = container.querySelector('dialog') as HTMLDialogElement;
    expect(dialog).toBeInTheDocument();
    expect(dialog.hasAttribute('open')).toBe(true);

    fireEvent.change(within(dialog).getByLabelText(/Common Name/i), {
      target: { value: 'Native Pawpaw' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Botanical Name/i), {
      target: { value: 'Asimina triloba' },
    });
    fireEvent.change(within(dialog).getByLabelText(/3-Letter Code/i), {
      target: { value: 'NPA' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Save Plant Species/i }));

    await waitFor(() => expect(dialog.hasAttribute('open')).toBe(false));

    const searchInput = within(catalogPopup).getByLabelText(/Search Plant Species/i);
    fireEvent.change(searchInput, { target: { value: 'Native Pawpaw' } });
    expect(within(catalogPopup).getByText('Native Pawpaw')).toBeInTheDocument();
  });

  it('edits an existing Custom Plant Species from the catalog pencil', async () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Plants/i }));

    const dialog = await createCustomSpecies(container, 'Test Elderberry', 'TEL');

    const catalogPopup = container.querySelector('[data-hud="catalog-popup"]') as HTMLElement;
    expect(within(catalogPopup).getByText('Test Elderberry')).toBeInTheDocument();

    fireEvent.click(within(catalogPopup).getByRole('button', { name: 'Edit Test Elderberry' }));
    await waitFor(() => expect(dialog.hasAttribute('open')).toBe(true));

    expect(
      within(dialog).getByRole('heading', { name: 'Edit Custom Plant Species' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Common Name/i)).toHaveValue('Test Elderberry');
    expect(within(dialog).getByLabelText(/3-Letter Code/i)).toHaveValue('TEL');

    fireEvent.change(within(dialog).getByLabelText(/Common Name/i), {
      target: { value: 'Renamed Elderberry' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(dialog.hasAttribute('open')).toBe(false));
    expect(within(catalogPopup).getByText('Renamed Elderberry')).toBeInTheDocument();
    expect(within(catalogPopup).queryByText('Test Elderberry')).toBeNull();
  });

  it('deletes a Custom Plant Species with cascading placement removal after confirmation', async () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Plants/i }));

    await createCustomSpecies(container, 'Test Elderberry', 'TEL');

    const catalogPopup = container.querySelector('[data-hud="catalog-popup"]') as HTMLElement;
    const captionBefore = catalogPopup.querySelector('.micro-caption')?.textContent;
    const totalBefore = Number(captionBefore?.match(/\d+/)?.[0] ?? 0);
    const placementCountBefore = container.querySelectorAll('[data-placement-id]').length;

    // Creating a species arms it, so the toggle already shows the armed state;
    // placing once gives deletion a placement to cascade.
    expect(
      within(catalogPopup).getByRole('button', { name: 'Stop placing Test Elderberry' }),
    ).toBeInTheDocument();
    const svg = container.querySelector('svg[data-canvas="site-svg"]') as SVGSVGElement;
    fireEvent.pointerDown(svg, { clientX: 300, clientY: 300, button: 0 });
    fireEvent.pointerUp(svg);
    await waitFor(() =>
      expect(container.querySelectorAll('[data-placement-id]').length).toBe(
        placementCountBefore + 1,
      ),
    );
    const inspector = container.querySelector('[data-hud="inspector-popup"]') as HTMLElement;
    expect(within(inspector).getByText('Test Elderberry')).toBeInTheDocument();

    // Open the delete confirmation from the catalog entry
    fireEvent.click(within(catalogPopup).getByRole('button', { name: 'Delete Test Elderberry' }));

    const heading = await screen.findByRole('heading', { name: 'Delete Test Elderberry?' });
    const deleteDialog = heading.closest('dialog') as HTMLDialogElement;
    expect(deleteDialog.hasAttribute('open')).toBe(true);
    expect(
      within(deleteDialog).getByText(
        /1 existing Plant Placement across all Design Scenarios will also be removed/,
      ),
    ).toBeInTheDocument();

    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Delete Test Elderberry?' })).toBeNull(),
    );
    // Cascade removed the placement everywhere, so the inspector closed.
    expect(container.querySelector('[data-hud="inspector-popup"]')).toBeNull();
    expect(container.querySelectorAll('[data-placement-id]').length).toBe(placementCountBefore);
    expect(within(catalogPopup).queryByText('Test Elderberry')).toBeNull();
    const captionAfter = catalogPopup.querySelector('.micro-caption')?.textContent;
    expect(Number(captionAfter?.match(/\d+/)?.[0] ?? 0)).toBe(totalBefore - 1);
  });

  it('inspects, drags, duplicates, deletes, hovers for tooltip, toggles Year 1 canopy, and edits Clearance Buffers', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Plants/i }));

    const placements = container.querySelectorAll('[data-placement-id]');
    const firstPlacement = placements[0] as SVGGElement;
    const firstId = firstPlacement.getAttribute('data-placement-id')!;

    // Hover triggers cursor-tracking hover-tooltip
    fireEvent.pointerEnter(firstPlacement, { clientX: 350, clientY: 320 });
    const tooltip = container.querySelector('[data-hud="hover-tooltip"]') as HTMLElement;
    expect(tooltip).toBeInTheDocument();
    fireEvent.pointerLeave(firstPlacement);
    expect(container.querySelector('[data-hud="hover-tooltip"]')).not.toBeInTheDocument();

    // Click/pointerdown selects placement and opens Plant Inspector
    fireEvent.pointerDown(firstPlacement, { clientX: 350, clientY: 320, button: 0 });
    const svg = container.querySelector('svg[data-canvas="site-svg"]')!;
    fireEvent.pointerMove(svg, { clientX: 380, clientY: 340 });
    fireEvent.pointerUp(svg, { clientX: 380, clientY: 340 });

    const inspector = container.querySelector('[data-hud="inspector-popup"]') as HTMLElement;
    expect(inspector).toBeInTheDocument();

    // Change Spacing Mode and Canopy Gap / Overlap in inspector
    const spacingSelect = within(inspector).getByLabelText(/Spacing Mode/i);
    fireEvent.change(spacingSelect, { target: { value: 'Strict' } });
    expect(spacingSelect).toHaveValue('Strict');

    const minClearanceInput = within(inspector).getByLabelText(/Canopy Gap \/ Overlap/i);
    fireEvent.change(minClearanceInput, { target: { value: '1.5' } });
    expect(minClearanceInput).toHaveValue(1.5);
    const autoBtn = within(inspector).getByRole('button', { name: /^Auto$/i });
    fireEvent.click(autoBtn);
    expect(minClearanceInput).toHaveValue(null);

    // Duplicate & Delete
    const countBeforeDup = container.querySelectorAll('[data-placement-id]').length;
    fireEvent.click(within(inspector).getByRole('button', { name: /Duplicate/i }));
    expect(container.querySelectorAll('[data-placement-id]').length).toBe(countBeforeDup + 1);

    fireEvent.click(within(inspector).getByRole('button', { name: /Remove/i }));
    expect(container.querySelectorAll('[data-placement-id]').length).toBe(countBeforeDup);
    expect(container.querySelector(`[data-placement-id="${firstId}"]`)).toBeInTheDocument();

    // Toggle Mature vs Year 1 canopy view
    const year1Btn = screen.getByRole('button', { name: /Mature vs Year 1 canopy preview/i });
    fireEvent.click(year1Btn);
    expect(year1Btn).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelectorAll('[data-year1-ring]').length).toBeGreaterThanOrEqual(1);

    // Open Buffers popover and adjust foundation clearance buffer
    fireEvent.click(screen.getByRole('button', { name: /Buffers/i }));
    const buffersPopover = container.querySelector('[data-hud="buffers-popover"]') as HTMLElement;
    expect(buffersPopover).toBeInTheDocument();
    const foundationSlider = within(buffersPopover).getByLabelText(/Foundation buffer/i);
    fireEvent.change(foundationSlider, { target: { value: '3' } });
    expect(within(buffersPopover).getByText('3.0 ft')).toBeInTheDocument();
  });

  it('propagates edited custom Plant Species specs to inspector, canvas, and Plant Schedule', async () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Plants/i }));

    const dialog = await createCustomSpecies(container, 'Edit Propagate Shrub', 'EPS');
    const catalogPopup = container.querySelector('[data-hud="catalog-popup"]') as HTMLElement;

    // Place the newly created (and armed) custom species on the canvas
    const svg = container.querySelector('svg[data-canvas="site-svg"]') as SVGSVGElement;
    const beforeCount = container.querySelectorAll('[data-placement-id]').length;
    fireEvent.pointerDown(svg, { clientX: 300, clientY: 300, button: 0 });
    fireEvent.pointerUp(svg);
    await waitFor(() =>
      expect(container.querySelectorAll('[data-placement-id]').length).toBe(beforeCount + 1),
    );

    const inspector = container.querySelector('[data-hud="inspector-popup"]') as HTMLElement;
    expect(within(inspector).getByText('Edit Propagate Shrub')).toBeInTheDocument();
    expect(within(inspector).getByText('EPS')).toBeInTheDocument();

    // Edit the custom species in the catalog
    fireEvent.click(
      within(catalogPopup).getByRole('button', { name: 'Edit Edit Propagate Shrub' }),
    );
    await waitFor(() => expect(dialog.hasAttribute('open')).toBe(true));
    expect(
      within(dialog).getByText(/updates 1 existing Plant Placement across all Design Scenarios/i),
    ).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/Common Name/i), {
      target: { value: 'Updated Propagate Tree' },
    });
    fireEvent.change(within(dialog).getByLabelText(/3-Letter Code/i), {
      target: { value: 'UPT' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Vertical Stratum/i), {
      target: { value: 'Tree' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Mature Width/i), {
      target: { value: '14' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(dialog.hasAttribute('open')).toBe(false));

    // Plant Inspector updates immediately
    expect(within(inspector).getByText('Updated Propagate Tree')).toBeInTheDocument();
    expect(within(inspector).getByText('UPT')).toBeInTheDocument();
    expect(within(inspector).getByText(/Tree · Deciduous/i)).toBeInTheDocument();
    expect(within(inspector).getByText(/14\.0 ft/)).toBeInTheDocument();

    // Armed pill updates too if still armed
    const armedPill = container.querySelector('[data-hud="armed-pill"]') as HTMLElement;
    expect(within(armedPill).getByText(/Updated Propagate Tree/i)).toBeInTheDocument();

    // Plant Schedule reflects the updated species
    fireEvent.click(screen.getByRole('button', { name: /Plant Schedule/i }));
    const scheduleDrawer = container.querySelector('[data-hud="schedule-drawer"]') as HTMLElement;
    expect(within(scheduleDrawer).getByText('Updated Propagate Tree')).toBeInTheDocument();
    expect(within(scheduleDrawer).getByText('UPT')).toBeInTheDocument();
  });
});
