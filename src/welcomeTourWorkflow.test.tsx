import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import App from './App';
import {
  DEFAULT_CLEARANCE_SETTINGS,
  INITIAL_SCENARIOS,
  INITIAL_SITE_BASE,
} from './data/sampleSite';
import { clearCanvasViewPrefs } from './services/canvasViewPrefs';
import { clearProjectDb, saveProjectRecord } from './services/persistence';
import {
  clearWelcomeDismissed,
  isWelcomeDismissed,
  markWelcomeDismissed,
} from './services/welcomePrefs';

describe('Welcome Card & Spotlight Quick Tour Workflows', () => {
  beforeEach(async () => {
    clearCanvasViewPrefs();
    clearWelcomeDismissed();
    await clearProjectDb();
  });

  it('auto-opens the Welcome card on first visit and dismisses via Explore Sample Property', async () => {
    const { container } = render(<App />);

    const welcomeModal = await waitFor(() => {
      const el = container.querySelector('[data-hud="welcome-modal"]') as HTMLDialogElement | null;
      expect(el).toHaveAttribute('open');
      return el!;
    });

    expect(within(welcomeModal).getByText('Welcome to GardenBeaver')).toBeInTheDocument();
    const exploreBtn = within(welcomeModal).getByRole('button', {
      name: /Explore Sample Property/i,
    });
    fireEvent.click(exploreBtn);

    expect(welcomeModal).not.toHaveAttribute('open');
    expect(isWelcomeDismissed()).toBe(true);
  });

  it('suppresses auto-open when welcome was already dismissed or when a saved project exists in IndexedDB', async () => {
    markWelcomeDismissed();
    const firstRender = render(<App />);
    await waitFor(() => {
      expect(firstRender.container.querySelector('[data-hud="left-rail"]')).toBeInTheDocument();
    });
    expect(
      firstRender.container.querySelector('[data-hud="welcome-modal"]'),
    ).not.toHaveAttribute('open');
    firstRender.unmount();

    clearWelcomeDismissed();
    await saveProjectRecord({
      site: INITIAL_SITE_BASE,
      scenarios: INITIAL_SCENARIOS,
      activeScenarioId: INITIAL_SCENARIOS[0]!.id,
      customSpecies: [],
      settings: {
        units: 'imperial',
        activeTab: 'sun-beds',
        siteReviewComplete: true,
        snapToGrid: true,
        gridStepFt: 5,
        clearanceSettings: DEFAULT_CLEARANCE_SETTINGS,
      },
    });

    const secondRender = render(<App />);
    await waitFor(() => {
      expect(secondRender.container.querySelector('[data-hud="left-rail"]')).toBeInTheDocument();
    });
    expect(
      secondRender.container.querySelector('[data-hud="welcome-modal"]'),
    ).not.toHaveAttribute('open');
  });

  it('transitions to a blank Site Base in Site Review when clicking Start My Property', async () => {
    const { container } = render(<App />);

    const welcomeModal = await waitFor(() => {
      const el = container.querySelector('[data-hud="welcome-modal"]') as HTMLDialogElement | null;
      expect(el).toHaveAttribute('open');
      return el!;
    });

    fireEvent.click(within(welcomeModal).getByRole('button', { name: /Start My Property/i }));

    expect(welcomeModal).not.toHaveAttribute('open');
    expect(isWelcomeDismissed()).toBe(true);
    expect(container.querySelector('[data-hud="site-review-drawer"]')).toBeInTheDocument();
    expect(screen.getByText('Untitled Site')).toBeInTheDocument();
  });

  it('walks through the 4-step Quick Tour, switches tabs automatically, and reopens via Left Rail Help', async () => {
    const { container } = render(<App />);

    const welcomeModal = await waitFor(() => {
      const el = container.querySelector('[data-hud="welcome-modal"]') as HTMLDialogElement | null;
      expect(el).toHaveAttribute('open');
      return el!;
    });

    fireEvent.click(within(welcomeModal).getByRole('button', { name: /Take a Quick Tour/i }));
    expect(welcomeModal).not.toHaveAttribute('open');

    const tour = container.querySelector('[data-hud="quick-tour"]') as HTMLElement;
    expect(tour).toBeInTheDocument();
    expect(within(tour).getByText('Step 1 of 4')).toBeInTheDocument();
    expect(within(tour).getByText('Site Review')).toBeInTheDocument();
    expect(container.querySelector('[data-hud="site-review-drawer"]')).toBeInTheDocument();

    // Step 2 -> Sun Map & Garden Beds
    fireEvent.click(within(tour).getByRole('button', { name: /Next/i }));
    expect(within(tour).getByText('Step 2 of 4')).toBeInTheDocument();
    expect(within(tour).getByText('Sun Map & Garden Beds')).toBeInTheDocument();
    expect(container.querySelector('[data-hud="site-review-drawer"]')).not.toBeInTheDocument();

    // Back -> Step 1
    fireEvent.click(within(tour).getByRole('button', { name: /Back/i }));
    expect(within(tour).getByText('Step 1 of 4')).toBeInTheDocument();

    // Advance to Step 4
    fireEvent.click(within(tour).getByRole('button', { name: /Next/i }));
    fireEvent.click(within(tour).getByRole('button', { name: /Next/i }));
    expect(within(tour).getByText('Step 3 of 4')).toBeInTheDocument();
    expect(within(tour).getByText('Planting & Clearances')).toBeInTheDocument();

    fireEvent.click(within(tour).getByRole('button', { name: /Next/i }));
    expect(within(tour).getByText('Step 4 of 4')).toBeInTheDocument();
    expect(within(tour).getByText('Design Scenarios & Export')).toBeInTheDocument();

    // Finish tour
    fireEvent.click(within(tour).getByRole('button', { name: /Resume Workspace/i }));
    expect(container.querySelector('[data-hud="quick-tour"]')).not.toBeInTheDocument();

    // Reopen Welcome card via '?' Help button in Left Rail
    const leftRail = container.querySelector('[data-hud="left-rail"]') as HTMLElement;
    fireEvent.click(within(leftRail).getByRole('button', { name: /Open Welcome & Quick Tour/i }));
    expect(welcomeModal).toHaveAttribute('open');
    expect(within(welcomeModal).getByRole('button', { name: /Resume Workspace/i })).toBeInTheDocument();
  });
});
