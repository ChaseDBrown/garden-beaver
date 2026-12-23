import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import App from './App';
import { clearCanvasViewPrefs } from './services/canvasViewPrefs';
import { projectStorage } from './services/projectStorage';

describe('Sun Map & Manual Override Brush workflow in Sun & Beds mode', () => {
  beforeEach(async () => {
    clearCanvasViewPrefs();
    await projectStorage.clear();
  });
  it('renders Sun Map and Slope Zones by default in Sun & Beds mode, updates live sun telemetry, and controls display via sun-popover', () => {
    const { container } = render(<App />);

    const sunMapLayer = container.querySelector('[data-layer="sun-map"]');
    expect(sunMapLayer).toBeInTheDocument();
    expect(sunMapLayer).toHaveAttribute('data-timeframe', 'growing-season');
    expect(sunMapLayer).toHaveAttribute('data-mode', 'continuous');

    // SlopeZone overlay renders in Sun & Beds mode with flow arrows; labels appear when Areas is toggled on
    const slopeLayer = container.querySelector('[data-layer="slope-zones"]');
    const slopeCuesLayer = container.querySelector('[data-layer="slope-zones-cues"]');
    expect(slopeLayer).toBeInTheDocument();
    expect(slopeCuesLayer).toBeInTheDocument();
    expect(screen.queryByText(/Gentle · Average/i)).not.toBeInTheDocument();
    expect(slopeCuesLayer!.querySelectorAll('[data-slope-arrow]').length).toBeGreaterThanOrEqual(2);

    // Toggle Areas labels on via Layers popover, then close it
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    const layersPopover = container.querySelector('[data-hud="layers-popover"]') as HTMLElement;
    fireEvent.click(within(layersPopover).getByLabelText('Areas'));
    expect(screen.getByText(/Gentle · Average/i)).toBeInTheDocument();
    expect(screen.getByText(/Moderate · Wet/i)).toBeInTheDocument();

    // Moving cursor over canvas shows live sun-hour readout in StatusFooter
    const svg = container.querySelector('svg[data-canvas="site-svg"]')!;
    fireEvent.pointerMove(svg, { clientX: 350, clientY: 320 });
    expect(screen.getByTestId('cursor-sun')).toHaveTextContent(
      /\d+\.\d+h\s+·\s+(Full Shade|Part Shade|Part Sun|Full Sun)/,
    );

    // Open Sun Map popover
    fireEvent.click(screen.getByRole('button', { name: /Sun Map/i }));
    const sunPopover = container.querySelector('[data-hud="sun-popover"]');
    expect(sunPopover).toBeInTheDocument();

    // Switch Continuous Hours -> Horticultural Bands
    fireEvent.click(within(sunPopover as HTMLElement).getByRole('button', { name: /Horticultural Bands/i }));
    expect(container.querySelector('[data-layer="sun-map"]')).toHaveAttribute('data-mode', 'bands');
    expect(within(sunPopover as HTMLElement).getByText('Full Shade')).toBeInTheDocument();
    expect(within(sunPopover as HTMLElement).getByText('Full Sun')).toBeInTheDocument();

    // Scrub timeframe to June 21 Solstice (index 3) and October (index 7)
    const timeframeSlider = within(sunPopover as HTMLElement).getByLabelText(/Sun timeframe/i);
    fireEvent.change(timeframeSlider, { target: { value: '3' } });
    expect(container.querySelector('[data-layer="sun-map"]')).toHaveAttribute('data-timeframe', 'june-solstice');
    expect(within(sunPopover as HTMLElement).getByText('June 21 Solstice')).toBeInTheDocument();

    fireEvent.change(timeframeSlider, { target: { value: '7' } });
    expect(container.querySelector('[data-layer="sun-map"]')).toHaveAttribute('data-timeframe', 'october');

    // Toggle Slope Zones visibility off via Layers popover (mutually exclusive with sun-popover)
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    expect(container.querySelector('[data-hud="sun-popover"]')).not.toBeInTheDocument();
    const slopeToggle = within(
      container.querySelector('[data-hud="layers-popover"]') as HTMLElement,
    ).getByLabelText(/Slope Zones/i);
    fireEvent.click(slopeToggle);
    expect(container.querySelector('[data-layer="slope-zones"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-layer="slope-zones-cues"]')).not.toBeInTheDocument();
  });

  it('toggles Existing Features Keep/Remove per Design Scenario and adjusts Obstacle heights in trees-popover mutually exclusively with sun-popover', () => {
    const { container } = render(<App />);

    // Enable Plants labels via Layers so Existing Feature status labels are displayed
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(
      within(container.querySelector('[data-hud="layers-popover"]') as HTMLElement).getByLabelText(
        'Plants',
      ),
    );

    // Open Sun Map popover first, then open Existing Features popover -> sun-popover must close (mutual exclusion)
    fireEvent.click(screen.getByRole('button', { name: /Sun Map controls/i }));
    expect(container.querySelector('[data-hud="sun-popover"]')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Existing Features & Heights/i }));
    expect(container.querySelector('[data-hud="sun-popover"]')).not.toBeInTheDocument();
    const treesPopover = container.querySelector('[data-hud="trees-popover"]') as HTMLElement;
    expect(treesPopover).toBeInTheDocument();

    // Toggle Mature Red Maple to Remove in scenario-pollinator
    const mapleRow = within(treesPopover).getByTestId('feature-row-front-red-maple');
    fireEvent.click(within(mapleRow).getByRole('button', { name: 'Remove' }));
    expect(screen.getByText(/Mature Red Maple · Removed/i)).toBeInTheDocument();

    // Kept shrubs also render height sliders
    const azaleaRow = within(treesPopover).getByTestId('feature-row-existing-porch-azalea');
    const azaleaSlider = within(azaleaRow).getByLabelText(/Existing Encore Azalea height/i) as HTMLInputElement;
    expect(azaleaSlider).toBeInTheDocument();
    fireEvent.change(azaleaSlider, { target: { value: '7' } });
    expect(within(azaleaRow).getByText('7 ft')).toBeInTheDocument();

    // Switching to second scenario keeps Mature Red Maple as Keep and isolates shrub height override (SiteBase not mutated)
    fireEvent.change(screen.getByLabelText('Active Design Scenario'), {
      target: { value: 'scenario-cypress-removed' },
    });
    expect(screen.getByText(/Mature Red Maple · Fixed/i)).toBeInTheDocument();
    const azaleaSliderOther = within(treesPopover).getByLabelText(
      /Existing Encore Azalea height/i,
    ) as HTMLInputElement;
    expect(azaleaSliderOther.value).toBe('4');

    // Adjust Main Residence height slider in second scenario; verify first scenario retains base height
    const houseSlider = within(treesPopover).getByLabelText(/Main Residence \(2-Story\) height/i);
    fireEvent.change(houseSlider, { target: { value: '32' } });
    expect(within(treesPopover).getByText('32 ft')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Active Design Scenario'), {
      target: { value: 'scenario-pollinator' },
    });
    const houseSliderFirst = within(treesPopover).getByLabelText(
      /Main Residence \(2-Story\) height/i,
    ) as HTMLInputElement;
    expect(houseSliderFirst.value).not.toBe('32');
  });

  it('paints Manual Sun Override Brush strokes per Design Scenario and resets cleanly', () => {
    const { container } = render(<App />);

    // Open sun-popover, then activate Sun Brush -> sun-popover must close
    fireEvent.click(screen.getByRole('button', { name: /Sun Map controls/i }));
    expect(container.querySelector('[data-hud="sun-popover"]')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Manual Sun Override Brush/i }));
    expect(container.querySelector('[data-hud="sun-popover"]')).not.toBeInTheDocument();

    const targetHoursSlider = screen.getByLabelText(/Brush target hours/i);
    const radiusSlider = screen.getByLabelText(/Brush radius/i);
    fireEvent.change(targetHoursSlider, { target: { value: '2' } });
    fireEvent.change(radiusSlider, { target: { value: '8' } });

    const svg = container.querySelector('svg[data-canvas="site-svg"]')!;
    fireEvent.pointerDown(svg, { clientX: 350, clientY: 320, button: 0 });
    fireEvent.pointerUp(svg);

    expect(screen.getByTestId('override-count')).toHaveTextContent('1 sun brush stroke');

    // Cursor at painted location reflects overridden 2.0h Full Shade
    fireEvent.pointerMove(svg, { clientX: 350, clientY: 320 });
    expect(screen.getByTestId('cursor-sun')).toHaveTextContent('2.0h · Full Shade');

    // Switching scenarios isolates manual overrides per scenario
    fireEvent.change(screen.getByLabelText('Active Design Scenario'), {
      target: { value: 'scenario-cypress-removed' },
    });
    expect(screen.queryByTestId('override-count')).not.toBeInTheDocument();

    // Switch back and Reset Brush
    fireEvent.change(screen.getByLabelText('Active Design Scenario'), {
      target: { value: 'scenario-pollinator' },
    });
    expect(screen.getByTestId('override-count')).toHaveTextContent('1 sun brush stroke');
    fireEvent.click(screen.getByRole('button', { name: /Reset Brush/i }));
    expect(screen.queryByTestId('override-count')).not.toBeInTheDocument();
  });
});
