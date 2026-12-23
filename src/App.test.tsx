import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { clearCanvasViewPrefs } from './services/canvasViewPrefs';
import { projectStorage } from './services/projectStorage';

describe('GardenBeaver App Shell and Calibrated Site Canvas', () => {
  beforeEach(async () => {
    clearCanvasViewPrefs();
    await projectStorage.clear();
  });

  it('renders the Left Vertical Rail workspace with canonical data-hud landmarks and Site Base fixtures', () => {
    const { container } = render(<App />);

    expect(container.querySelector('[data-hud="left-rail"]')).toBeInTheDocument();
    expect(container.querySelector('[data-hud="context-chip"]')).toBeInTheDocument();
    expect(container.querySelector('[data-hud="compass-rose"]')).toBeInTheDocument();
    expect(container.querySelector('[data-hud="zoom-hud"]')).toBeInTheDocument();
    expect(container.querySelector('[data-hud="bottom-dock"]')).toBeInTheDocument();

    expect(screen.getByText('742 Maplewood Residence')).toBeInTheDocument();
    expect(screen.getByText('Z8a')).toBeInTheDocument();
    expect(screen.getByText('18°')).toBeInTheDocument();
    const leftRail = container.querySelector('[data-hud="left-rail"]') as HTMLElement;
    expect(within(leftRail).getByRole('button', { name: /Sun/i })).toBeInTheDocument();
    expect(within(leftRail).getByRole('button', { name: /Plants/i })).toBeInTheDocument();
    expect(within(leftRail).getByRole('button', { name: /Site/i })).toBeInTheDocument();

    // Site Base obstacles and non-interactive monochrome Fixed existing features (labels default off until toggled or hovered)
    expect(container.querySelector('[data-obstacle-id="house-main"]')).toBeInTheDocument();
    expect(container.querySelector('[data-feature-id="front-red-maple"]')).toBeInTheDocument();
    expect(screen.queryByText('Main Residence (2-Story)')).not.toBeInTheDocument();
    expect(screen.queryByText(/Mature Red Maple · Fixed/i)).not.toBeInTheDocument();
    const existingFeaturesLayer = container.querySelector('[data-layer="existing-features"]');
    expect(existingFeaturesLayer).toHaveAttribute('data-interactive', 'false');

    // Enabling Structures and Plants labels via Layers reveals them
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const layersPopover = container.querySelector('[data-hud="layers-popover"]') as HTMLElement;
    expect(layersPopover).toBeInTheDocument();
    fireEvent.click(within(layersPopover).getByLabelText('Structures'));
    fireEvent.click(within(layersPopover).getByLabelText('Plants'));
    expect(screen.getByText('Main Residence (2-Story)')).toBeInTheDocument();
    expect(screen.getByText(/Mature Red Maple · Fixed/i)).toBeInTheDocument();
  });

  it('toggles Imperial/Metric units, grid snapping, pan mode, and zoom controls', () => {
    render(<App />);

    const unitBtn = screen.getByRole('button', { name: /Switch measurement units/i });
    expect(unitBtn).toHaveTextContent('ft');
    fireEvent.click(unitBtn);
    expect(unitBtn).toHaveTextContent('m');

    const snapBtn = screen.getByRole('button', { name: /Coordinate Grid snap/i });
    expect(snapBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(snapBtn);
    expect(snapBtn).toHaveAttribute('aria-pressed', 'false');

    const panBtn = screen.getByRole('button', { name: /Pan canvas/i });
    expect(panBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(panBtn);
    expect(panBtn).toHaveAttribute('aria-pressed', 'true');

    expect(screen.getByText('100%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByText('120%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fit property to view' }));
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('updates live cursor coordinate readout as the pointer moves across the canvas and omits cursor-sun in Site Review', () => {
    const { container } = render(<App />);
    const svg = container.querySelector('svg[data-canvas="site-svg"]');
    expect(svg).toBeInTheDocument();

    fireEvent.pointerMove(svg!, { clientX: 400, clientY: 300 });
    expect(screen.getByTestId('cursor-coords')).toHaveTextContent(/\d+\.\d\s+ft,\s+-?\d+\.\d\s+ft/i);
    expect(screen.getByTestId('cursor-sun')).toBeInTheDocument();

    // In Site Review, coordinates remain live via cursorStore while cursor-sun is omitted
    const rail = container.querySelector('[data-hud="left-rail"]') as HTMLElement;
    fireEvent.click(within(rail).getByRole('button', { name: /Site/i }));
    fireEvent.pointerMove(svg!, { clientX: 420, clientY: 320 });
    expect(screen.getByTestId('cursor-coords')).toHaveTextContent(/\d+\.\d\s+ft,\s+-?\d+\.\d\s+ft/i);
    expect(screen.queryByTestId('cursor-sun')).not.toBeInTheDocument();

    // Returning to Sun & Beds restores cursor-sun
    fireEvent.click(within(rail).getByRole('button', { name: /Sun/i }));
    fireEvent.pointerMove(svg!, { clientX: 420, clientY: 320 });
    expect(screen.getByTestId('cursor-sun')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Switch measurement units/i }));
    fireEvent.pointerMove(svg!, { clientX: 400, clientY: 300 });
    expect(screen.getByTestId('cursor-coords')).toHaveTextContent(/\d+\.\d\s+m,\s+-?\d+\.\d\s+m/i);
    expect(screen.getAllByText('5m').length).toBeGreaterThanOrEqual(2);
  });

  it('switches Design Scenarios without mutating SiteBase and unlocks fixtures only in Site Review', () => {
    const { container } = render(<App />);

    const scenarioSelect = screen.getByLabelText('Active Design Scenario');
    fireEvent.change(scenarioSelect, { target: { value: 'scenario-cypress-removed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(
      within(container.querySelector('[data-hud="layers-popover"]') as HTMLElement).getByLabelText(
        'Plants',
      ),
    );
    expect(screen.getByText(/Overgrown Leyland Cypress · Removed/i)).toBeInTheDocument();

    const existingLayer = container.querySelector('[data-layer="existing-features"]');
    expect(existingLayer).toHaveAttribute('data-interactive', 'false');

    fireEvent.click(screen.getByRole('button', { name: /Site/i }));
    expect(existingLayer).toHaveAttribute('data-interactive', 'true');
    expect(container.querySelector('[data-hud="site-review-drawer"]')).toBeInTheDocument();
    expect(container.querySelector('[data-layer="site-photos"]')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Plants/i }));
    expect(existingLayer).toHaveAttribute('data-interactive', 'false');
    expect(container.querySelector('[data-hud="site-review-drawer"]')).not.toBeInTheDocument();
  });

  it('opens Site Photo preview on pin click, edits site notes, and manages Design Scenarios via ContextChip', async () => {
    const { container } = render(<App />);

    // Enter Site Review and click a Site Photo pin
    fireEvent.click(screen.getByRole('button', { name: /Site/i }));

    const photoPin = screen.getByRole('button', {
      name: /Site Photo 1: Front Facade & Mature Maple/i,
    });
    fireEvent.click(photoPin);

    const inspector = container.querySelector('[data-hud="inspector-popup"]') as HTMLElement;
    expect(inspector).toBeInTheDocument();
    expect(within(inspector).getByText(/EXIF Compass Detected/i)).toBeInTheDocument();

    const notesInput = screen.getByLabelText(/Site notes/i);
    fireEvent.change(notesInput, { target: { value: 'Checked morning sunlight angle' } });
    expect(notesInput).toHaveValue('Checked morning sunlight angle');

    // Create & duplicate a Design Scenario in ContextChip
    fireEvent.click(screen.getByRole('button', { name: /Manage Design Scenarios/i }));
    fireEvent.change(screen.getByLabelText(/New Design Scenario name/i), {
      target: { value: 'Front Shade Plan' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Create$/i }));

    await waitFor(() =>
      expect(screen.getByLabelText('Active Design Scenario')).toHaveTextContent('Front Shade Plan'),
    );

    // SiteBase property name and edited Site Photo note remain intact across scenarios
    expect(screen.getByText('742 Maplewood Residence')).toBeInTheDocument();
    expect(screen.getByLabelText(/Site notes/i)).toHaveValue('Checked morning sunlight angle');
  });

  it('authors a new curved Garden Bed, reshapes/toggles/inserts/deletes vertices, punches a cutout, and updates Bed Inspector live', () => {
    const { container } = render(<App />);

    // Starter beds render in Sun & Beds mode, and Area labels appear when toggled in Layers
    expect(container.querySelectorAll('[data-bed-id]').length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByText('Maple Shade & Woodland Ring')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(
      within(container.querySelector('[data-hud="layers-popover"]') as HTMLElement).getByLabelText(
        'Areas',
      ),
    );
    expect(screen.getByText('Maple Shade & Woodland Ring')).toBeInTheDocument();

    // Start drawing a new bed via BottomDock
    fireEvent.click(screen.getByRole('button', { name: /New Garden Bed/i }));
    expect(screen.getByText(/Click canvas to add vertices \(0 placed\)/i)).toBeInTheDocument();

    const svg = container.querySelector('svg[data-canvas="site-svg"]')!;
    // Place 4 points on the canvas (client coordinates map via fallback 120x120 viewBox in JSDOM)
    fireEvent.pointerDown(svg, { clientX: 100, clientY: 100 });
    fireEvent.pointerDown(svg, { clientX: 250, clientY: 100 });
    fireEvent.pointerDown(svg, { clientX: 250, clientY: 220 });
    fireEvent.pointerDown(svg, { clientX: 100, clientY: 220 });
    expect(screen.getByText(/4 placed/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Finish/i }));

    // Bed Inspector pop-up opens on the right edge with canonical data-hud="inspector-popup"
    const inspector = container.querySelector('[data-hud="inspector-popup"]');
    expect(inspector).toBeInTheDocument();
    expect(screen.getByLabelText('Bed Name')).toHaveValue('Garden Bed 5');

    // Edit bed metadata and mulch depth
    fireEvent.change(screen.getByLabelText('Bed Name'), {
      target: { value: 'East Azalea Curve' },
    });
    fireEvent.change(screen.getByLabelText('Default Spacing Mode'), {
      target: { value: 'Strict' },
    });
    fireEvent.change(screen.getByLabelText('Mulch Depth'), {
      target: { value: '4' },
    });
    expect(screen.getByText('4"')).toBeInTheDocument();

    // Toggle vertex #1 from smooth to sharp by clicking its handle
    const vertex1 = screen.getByRole('button', { name: /Bed vertex 1 \(curved\)/i });
    fireEvent.pointerDown(vertex1, { clientX: 100, clientY: 100 });
    fireEvent.pointerUp(vertex1, { clientX: 100, clientY: 100 });
    expect(screen.getByRole('button', { name: /Bed vertex 1 \(sharp\)/i })).toBeInTheDocument();

    // Insert a vertex via edge (+) midpoint handle
    const midpoint1 = screen.getByRole('button', { name: /Insert vertex on edge 1/i });
    fireEvent.click(midpoint1);
    expect(screen.getByRole('button', { name: /Bed vertex 5/i })).toBeInTheDocument();

    // Delete a vertex via Delete key on focused handle
    const vertex5 = screen.getByRole('button', { name: /Bed vertex 5/i });
    fireEvent.keyDown(vertex5, { key: 'Delete' });
    expect(screen.queryByRole('button', { name: /Bed vertex 5/i })).not.toBeInTheDocument();

    // Punch an interior cutout
    fireEvent.click(screen.getByRole('button', { name: /Add Cutout/i }));
    fireEvent.pointerDown(svg, { clientX: 140, clientY: 140 });
    fireEvent.pointerDown(svg, { clientX: 190, clientY: 140 });
    fireEvent.pointerDown(svg, { clientX: 190, clientY: 180 });
    fireEvent.click(screen.getByRole('button', { name: /Finish/i }));
    expect(screen.getByText(/Cutouts \(1\)/i)).toBeInTheDocument();

    // Switching to Plants mode closes Bed Inspector
    fireEvent.click(screen.getByRole('button', { name: /Plants/i }));
    expect(container.querySelector('[data-hud="inspector-popup"]')).not.toBeInTheDocument();
  });

  it('auto-closes a new bed when clicking near the start vertex, supports dragging vertices, and deletes beds', () => {
    const { container } = render(<App />);
    const svg = container.querySelector('svg[data-canvas="site-svg"]')!;

    fireEvent.click(screen.getByRole('button', { name: /New Garden Bed/i }));
    fireEvent.pointerDown(svg, { clientX: 120, clientY: 120 });
    fireEvent.pointerDown(svg, { clientX: 260, clientY: 120 });
    fireEvent.pointerDown(svg, { clientX: 260, clientY: 220 });
    // Click right near start vertex (120, 120) -> auto-closes without clicking Finish
    fireEvent.pointerDown(svg, { clientX: 121, clientY: 121 });

    expect(container.querySelector('[data-hud="inspector-popup"]')).toBeInTheDocument();
    expect(screen.getByLabelText('Bed Name')).toHaveValue('Garden Bed 5');

    // Drag vertex 1 without toggling its smooth state
    const vertex1 = screen.getByRole('button', { name: /Bed vertex 1 \(curved\)/i });
    const prevCx = vertex1.getAttribute('cx');
    fireEvent.pointerDown(vertex1, { clientX: 120, clientY: 120 });
    fireEvent.pointerMove(svg, { clientX: 160, clientY: 150 });
    fireEvent.pointerUp(svg, { clientX: 160, clientY: 150 });
    const vertex1After = screen.getByRole('button', { name: /Bed vertex 1 \(curved\)/i });
    expect(vertex1After.getAttribute('cx')).not.toBe(prevCx);

    // Delete the created bed
    fireEvent.click(screen.getByRole('button', { name: 'Delete garden bed' }));
    expect(container.querySelector('[data-hud="inspector-popup"]')).not.toBeInTheDocument();
    expect(screen.queryByText('Garden Bed 5')).not.toBeInTheDocument();
  });

  it('unlocks Site Base fixtures, scale ruler, North rotation, and custom colors in Site Review, then locks fixtures on Done', () => {
    const { container } = render(<App />);

    // Open Site Review via the quiet bottom-left rail button
    fireEvent.click(screen.getByRole('button', { name: /Site/i }));
    expect(container.querySelector('[data-layer="calibration-ruler"]')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lot corner 1/i })).toBeInTheDocument();

    // Rotate Compass North & edit Property Name + Latitude (deriving USDA Zone)
    fireEvent.change(screen.getByLabelText(/Compass North Rotation/i), {
      target: { value: '35' },
    });
    expect(within(container.querySelector('[data-hud="compass-rose"]')!).getByText('35°')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Property Name/i), {
      target: { value: '910 Cedar Lane' },
    });
    expect(within(container.querySelector('[data-hud="context-chip"]')!).getByText('910 Cedar Lane')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Latitude/i), { target: { value: '44.98' } });
    expect(within(container.querySelector('[data-hud="context-chip"]')!).getByText('Z5b')).toBeInTheDocument();

    // Click Main Residence obstacle to open SiteFixtureInspector and customize its color
    const houseGroup = container.querySelector('[data-obstacle-id="house-main"]')!;
    fireEvent.pointerDown(houseGroup, { clientX: 200, clientY: 200 });
    const inspector = container.querySelector('[data-hud="inspector-popup"]') as HTMLElement;
    expect(inspector).toBeInTheDocument();
    expect(within(inspector).getByText(/Edit Structure \/ Obstacle/i)).toBeInTheDocument();

    fireEvent.click(within(inspector).getByRole('button', { name: /Set color to Charcoal/i }));
    expect(screen.getByText('Main Residence (2-Story)')).toHaveAttribute('fill', '#ffffff');

    // Clicking a Site Photo pin switches inspector-popup cleanly (mutual exclusion)
    fireEvent.click(
      screen.getByRole('button', { name: /Site Photo 1: Front Facade & Mature Maple/i }),
    );
    expect(container.querySelectorAll('[data-hud="inspector-popup"]')).toHaveLength(1);
    expect(screen.getByLabelText(/Site notes/i)).toBeInTheDocument();

    // Add a new structure (+ Structure) and an existing planting (+ Existing Plant)
    const svg = container.querySelector('svg[data-canvas="site-svg"]')!;
    fireEvent.click(screen.getByRole('button', { name: 'Add Structure' }));
    fireEvent.pointerDown(svg, { clientX: 100, clientY: 100 });
    fireEvent.pointerDown(svg, { clientX: 160, clientY: 100 });
    fireEvent.pointerDown(svg, { clientX: 160, clientY: 150 });
    fireEvent.click(screen.getByRole('button', { name: /^Finish$/i }));
    expect(screen.getByText(/New Structure 9/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add Existing Plant' }));
    fireEvent.pointerDown(svg, { clientX: 180, clientY: 180 });
    expect(screen.getByText(/Existing Shrub 6/i)).toBeInTheDocument();

    // Complete Site Review -> moves back to Sun & Beds, locks fixtures, keeps custom color
    fireEvent.click(
      within(container.querySelector('[data-hud="site-review-drawer"]')!).getByRole('button', {
        name: /Done/i,
      }),
    );

    expect(container.querySelector('[data-hud="site-review-drawer"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-layer="calibration-ruler"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-layer="obstacles"]')).toHaveAttribute(
      'data-interactive',
      'false',
    );
    expect(container.querySelector('[data-layer="existing-features"]')).toHaveAttribute(
      'data-interactive',
      'false',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(
      within(container.querySelector('[data-hud="layers-popover"]') as HTMLElement).getByLabelText(
        'Structures',
      ),
    );
    expect(screen.getByText('Main Residence (2-Story)')).toHaveAttribute('fill', '#ffffff');

    // Site button remains tucked in the bottom-left utility rail
    const leftRail = container.querySelector('[data-hud="left-rail"]')!;
    expect(
      within(leftRail.querySelector('.rail-bottom')!).getByRole('button', { name: /Site/i }),
    ).toBeInTheDocument();
  });

  it('configures Vision Provider Settings, runs extraction into Site Review overlaid on Property Survey, and toggles before/after comparison', async () => {
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    const OrigImage = globalThis.Image;
    URL.createObjectURL = vi.fn(() => 'blob:survey-test-url');
    URL.revokeObjectURL = vi.fn();
    globalThis.Image = class MockImage {
      naturalWidth = 1200;
      naturalHeight = 1600;
      onload: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => this.onload?.());
      }
    } as unknown as typeof Image;

    try {
      const { container } = render(<App />);

      // Enter Site Review and upload a Property Survey
      fireEvent.click(screen.getByRole('button', { name: /Site/i }));
      const surveyInput = screen.getByLabelText(/Upload Property Survey/i);
      const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'survey.png', {
        type: 'image/png',
      });
      fireEvent.change(surveyInput, { target: { files: [pngFile] } });
      await waitFor(() =>
        expect(
          container.querySelector('[data-layer="property-survey-underlay"]'),
        ).toBeInTheDocument(),
      );

      // Open Vision Provider Settings modal and save Offline Deterministic Fixture
      fireEvent.click(screen.getByRole('button', { name: /Configure Vision Provider/i }));
      expect(screen.getByRole('heading', { name: /Vision Provider Settings/i })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('radio', { name: /Offline Deterministic Fixture/i }));
      fireEvent.click(screen.getByRole('button', { name: /Save Settings/i }));

      // Run extraction into Site Review -> defaults to Extracted Site Base view
      fireEvent.click(screen.getByRole('button', { name: /Extract Survey Geometry/i }));
      await waitFor(() =>
        expect(container.querySelector('[data-feature-id="feat-extracted-holly"]')).toBeInTheDocument(),
      );

      expect(
        container.querySelector('[data-layer="property-survey-underlay"]'),
      ).not.toBeInTheDocument();
      expect(container.querySelector('[data-layer="obstacles"]')).toBeInTheDocument();
      expect(container.querySelector('[data-layer="existing-features"]')).toBeInTheDocument();
      expect(container.querySelector('[data-layer="slope-zones"]')).toBeInTheDocument();

      // Toggle to Overlay mode shows Property Survey underlay + translucent extracted Obstacles + Existing Features + Slope Zones
      fireEvent.click(screen.getByRole('button', { name: 'Overlay' }));
      expect(container.querySelector('[data-layer="property-survey-underlay"]')).toBeInTheDocument();
      expect(container.querySelector('[data-layer="obstacles"]')).toHaveAttribute(
        'data-translucent',
        'true',
      );
      expect(container.querySelector('[data-layer="existing-features"]')).toBeInTheDocument();
      expect(container.querySelector('[data-layer="slope-zones"]')).toBeInTheDocument();

      // Toggle to Original Survey (before)
      fireEvent.click(screen.getByRole('button', { name: 'Original Survey' }));
      expect(container.querySelector('[data-layer="property-survey-underlay"]')).toBeInTheDocument();
      expect(container.querySelector('[data-layer="obstacles"]')).not.toBeInTheDocument();
      expect(container.querySelector('[data-layer="slope-zones"]')).not.toBeInTheDocument();

      // Toggle to Extracted Site Base (after)
      fireEvent.click(screen.getByRole('button', { name: 'Extracted Site Base' }));
      expect(
        container.querySelector('[data-layer="property-survey-underlay"]'),
      ).not.toBeInTheDocument();
      expect(container.querySelector('[data-layer="obstacles"]')).toBeInTheDocument();
      expect(container.querySelector('[data-layer="slope-zones"]')).toBeInTheDocument();
    } finally {
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
      globalThis.Image = OrigImage;
    }
  });

  it('starts a New Blank Site from ContextChip and switches into Site Review with empty fixtures', () => {
    const { container } = render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Manage Design Scenarios/i }));
    fireEvent.click(screen.getByRole('button', { name: /New Blank Site/i }));
    fireEvent.click(screen.getByRole('button', { name: /Create Blank Site/i }));

    expect(screen.getByText('Untitled Site')).toBeInTheDocument();
    expect(container.querySelector('[data-hud="site-review-drawer"]')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-obstacle-id]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-feature-id]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-slope-zone-id]')).toHaveLength(0);

    const leftRail = container.querySelector('[data-hud="left-rail"]')!;
    expect(
      within(leftRail.querySelector('.rail-nav')!).getByRole('button', { name: /Site/i }),
    ).toBeInTheDocument();
  });

  it('selects, edits, draws, and locks Slope Zones across Site Review and Sun & Beds', () => {
    const { container } = render(<App />);

    // Enter Site Review
    fireEvent.click(screen.getByRole('button', { name: /Site/i }));
    const slopeLayer = container.querySelector('[data-layer="slope-zones"]');
    expect(slopeLayer).toHaveAttribute('data-interactive', 'true');

    // Select an existing Slope Zone polygon and update steepness/drainage
    const rearSwalePoly = container.querySelector('[data-slope-zone-id="rear-swale"] polygon')!;
    fireEvent.pointerDown(rearSwalePoly);
    expect(screen.getByRole('heading', { name: /Edit Slope Zone/i })).toBeInTheDocument();
    expect(container.querySelector('[data-layer="slope-zone-handles"]')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Steepness$/i), { target: { value: 'Steep' } });
    fireEvent.change(screen.getByLabelText(/^Drainage$/i), { target: { value: 'Dry' } });
    expect(screen.getByText(/Slope: Steep · Dry/i)).toBeInTheDocument();

    // Draw a new Slope Zone using + Slope
    const svg = container.querySelector('svg[data-canvas="site-svg"]')!;
    fireEvent.click(screen.getByRole('button', { name: 'Add Slope Zone' }));
    fireEvent.pointerDown(svg, { clientX: 200, clientY: 200 });
    fireEvent.pointerDown(svg, { clientX: 260, clientY: 200 });
    fireEvent.pointerDown(svg, { clientX: 260, clientY: 260 });
    fireEvent.click(screen.getByRole('button', { name: /^Finish$/i }));

    expect(screen.getByLabelText(/Zone Name/i)).toHaveValue('Slope Zone 3');
    expect(container.querySelectorAll('[data-slope-zone-id]')).toHaveLength(3);

    // Leaving Site Review locks Slope Zones
    fireEvent.click(
      within(container.querySelector('[data-hud="site-review-drawer"]')!).getByRole('button', {
        name: /Done/i,
      }),
    );
    expect(container.querySelector('[data-layer="slope-zones"]')).toHaveAttribute(
      'data-interactive',
      'false',
    );
    expect(container.querySelector('[data-layer="slope-zone-handles"]')).not.toBeInTheDocument();
  });

  it('toggles Slope Zones and Sun Map across tabs via Layers and persists preferences in localStorage', () => {
    const { container, unmount } = render(<App />);

    // Switch to Planting: both Sun Map and Slope Zones render by default, and plant badges remain even with labels off
    fireEvent.click(screen.getByRole('button', { name: /Plants/i }));
    expect(container.querySelector('[data-layer="sun-map"]')).toBeInTheDocument();
    expect(container.querySelector('[data-layer="slope-zones"]')).toBeInTheDocument();
    expect(container.querySelector('[data-layer="slope-zones-cues"]')).toBeInTheDocument();
    expect(screen.queryByText('Maple Shade & Woodland Ring')).not.toBeInTheDocument();

    // Open Layers in Planting and toggle Sun Map off, Slope Zones off, and Areas on
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const layers = container.querySelector('[data-hud="layers-popover"]') as HTMLElement;
    expect(within(layers).getByLabelText('Sun Map')).toBeInTheDocument();
    fireEvent.click(within(layers).getByLabelText('Sun Map'));
    fireEvent.click(within(layers).getByLabelText('Slope Zones'));
    fireEvent.click(within(layers).getByLabelText('Areas'));

    expect(container.querySelector('[data-layer="sun-map"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-layer="slope-zones"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-layer="slope-zones-cues"]')).not.toBeInTheDocument();
    expect(screen.getByText('Maple Shade & Woodland Ring')).toBeInTheDocument();

    // In Site Review, Sun Map toggle is omitted from Layers while Slope Zones remains toggleable
    fireEvent.click(screen.getByRole('button', { name: /Site/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const siteLayers = container.querySelector('[data-hud="layers-popover"]') as HTMLElement;
    expect(within(siteLayers).queryByLabelText('Sun Map')).not.toBeInTheDocument();
    expect(within(siteLayers).getByLabelText('Slope Zones')).not.toBeChecked();
    fireEvent.click(within(siteLayers).getByLabelText('Slope Zones'));
    expect(container.querySelector('[data-layer="slope-zones"]')).toBeInTheDocument();

    // Remounting preserves persisted Layer preferences from localStorage
    unmount();
    const remounted = render(<App />);
    expect(remounted.container.querySelector('[data-layer="sun-map"]')).not.toBeInTheDocument();
    expect(remounted.container.querySelector('[data-layer="slope-zones"]')).toBeInTheDocument();
    expect(remounted.getByText('Maple Shade & Woodland Ring')).toBeInTheDocument();

    // Turning Slope Zones off and clicking the Sun tab turns both Sun Map and Slope Zones back on
    fireEvent.click(remounted.getByRole('button', { name: 'Layers' }));
    fireEvent.click(
      within(
        remounted.container.querySelector('[data-hud="layers-popover"]') as HTMLElement,
      ).getByLabelText('Slope Zones'),
    );
    expect(remounted.container.querySelector('[data-layer="slope-zones"]')).not.toBeInTheDocument();

    const rail = remounted.container.querySelector('[data-hud="left-rail"]') as HTMLElement;
    fireEvent.click(within(rail).getByRole('button', { name: /Sun/i }));
    expect(remounted.container.querySelector('[data-layer="sun-map"]')).toBeInTheDocument();
    expect(remounted.container.querySelector('[data-layer="slope-zones"]')).toBeInTheDocument();
    expect(remounted.container.querySelector('[data-layer="slope-zones-cues"]')).toBeInTheDocument();

    fireEvent.click(remounted.getByRole('button', { name: 'Layers' }));
    const sunLayers = remounted.container.querySelector('[data-hud="layers-popover"]') as HTMLElement;
    expect(within(sunLayers).getByLabelText('Sun Map')).toBeChecked();
    expect(within(sunLayers).getByLabelText('Slope Zones')).toBeChecked();
  });
});
