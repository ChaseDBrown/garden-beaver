import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import App from './App';
import { clearProjectDb } from './services/persistence';

describe('GardenBeaver App Shell and Calibrated Site Canvas', () => {
  beforeEach(async () => {
    await clearProjectDb();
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
    expect(screen.getByRole('button', { name: /Sun/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Plants/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Site/i })).toBeInTheDocument();

    // Site Base obstacles and non-interactive monochrome Fixed existing features
    expect(screen.getByText('Main Residence (2-Story)')).toBeInTheDocument();
    const fixedTreeLabel = screen.getByText(/Mature Red Maple · Fixed/i);
    expect(fixedTreeLabel).toBeInTheDocument();
    const existingFeaturesLayer = container.querySelector('[data-layer="existing-features"]');
    expect(existingFeaturesLayer).toHaveAttribute('data-interactive', 'false');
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

  it('updates live cursor coordinate readout as the pointer moves across the canvas', () => {
    const { container } = render(<App />);
    const svg = container.querySelector('svg[data-canvas="site-svg"]');
    expect(svg).toBeInTheDocument();

    fireEvent.pointerMove(svg!, { clientX: 400, clientY: 300 });
    expect(screen.getByTestId('cursor-coords')).toHaveTextContent(/\d+\.\d\s+ft,\s+-?\d+\.\d\s+ft/i);

    fireEvent.click(screen.getByRole('button', { name: /Switch measurement units/i }));
    fireEvent.pointerMove(svg!, { clientX: 400, clientY: 300 });
    expect(screen.getByTestId('cursor-coords')).toHaveTextContent(/\d+\.\d\s+m,\s+-?\d+\.\d\s+m/i);
    expect(screen.getAllByText('5m').length).toBeGreaterThanOrEqual(2);
  });

  it('switches Design Scenarios without mutating SiteBase and unlocks fixtures only in Site Review', () => {
    const { container } = render(<App />);

    const scenarioSelect = screen.getByLabelText('Active Design Scenario');
    fireEvent.change(scenarioSelect, { target: { value: 'scenario-cypress-removed' } });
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
});
