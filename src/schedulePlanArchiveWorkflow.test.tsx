import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from './data/sampleSite';
import { clearProjectDb, loadAssetBlob, saveAssetBlob } from './services/persistence';
import { exportProjectArchiveBytes } from './services/projectArchive';

describe('Plant Schedule, Planting Plan & .gardenbeaver Archive Workflows', () => {
  beforeEach(async () => {
    await clearProjectDb();
  });

  it('toggles Plant Schedule drawer while enforcing HUD No-Overlap mutual exclusion and exports CSV', () => {
    const originalCreateObjectUrl = URL.createObjectURL;
    const originalRevokeObjectUrl = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:csv-download');
    URL.revokeObjectURL = vi.fn();

    try {
      const { container } = render(<App />);
      fireEvent.click(screen.getByRole('button', { name: /Plants/i }));

      // Open Add Plant catalog popup first, plus select a placement so inspector opens
      fireEvent.click(screen.getByRole('button', { name: /Add Plant/i }));
      expect(container.querySelector('[data-hud="catalog-popup"]')).toBeInTheDocument();
      expect(container.querySelector('[data-hud="color-legend"]')).toBeInTheDocument();

      const firstPlacement = container.querySelector('[data-placement-id]')!;
      fireEvent.pointerDown(firstPlacement, { clientX: 350, clientY: 320, button: 0 });
      fireEvent.pointerUp(firstPlacement, { clientX: 350, clientY: 320 });
      expect(container.querySelector('[data-hud="inspector-popup"]')).toBeInTheDocument();

      // Open Plant Schedule drawer -> MUST close catalog-popup, inspector-popup, buffers-popover & hide color-legend
      fireEvent.click(screen.getByRole('button', { name: /Plant Schedule/i }));

      const scheduleDrawer = container.querySelector('[data-hud="schedule-drawer"]') as HTMLElement;
      expect(scheduleDrawer).toBeInTheDocument();
      expect(container.querySelector('[data-hud="catalog-popup"]')).not.toBeInTheDocument();
      expect(container.querySelector('[data-hud="inspector-popup"]')).not.toBeInTheDocument();
      expect(container.querySelector('[data-hud="buffers-popover"]')).not.toBeInTheDocument();
      expect(container.querySelector('[data-hud="color-legend"]')).not.toBeInTheDocument();

      // Shows bulk mulch estimate and kept Existing Features exclusion note
      expect(scheduleDrawer).toHaveTextContent(/Total Bulk Mulch/i);
      expect(scheduleDrawer).toHaveTextContent(/excluded from purchase quantities/i);

      // Export CSV triggers Blob download
      fireEvent.click(within(scheduleDrawer).getByRole('button', { name: /Export CSV/i }));
      expect(URL.createObjectURL).toHaveBeenCalledTimes(1);

      // Closing schedule restores color-legend
      fireEvent.click(
        within(scheduleDrawer).getByRole('button', { name: /Close Plant Schedule/i }),
      );
      expect(container.querySelector('[data-hud="schedule-drawer"]')).not.toBeInTheDocument();
      expect(container.querySelector('[data-hud="color-legend"]')).toBeInTheDocument();
    } finally {
      URL.createObjectURL = originalCreateObjectUrl;
      URL.revokeObjectURL = originalRevokeObjectUrl;
    }
  });

  it('opens the architectural 2D Planting Plan modal from BottomDock and closes cleanly', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Plants/i }));

    fireEvent.click(screen.getByRole('button', { name: /Planting Plan/i }));

    const dialog = container.querySelector('dialog.gb-dialog-wide') as HTMLDialogElement;
    expect(dialog).toBeInTheDocument();
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.querySelector('svg[data-canvas="planting-plan-svg"]')).toBeInTheDocument();
    expect(within(dialog).getByRole('table')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /Close Planting Plan/i }));
    expect(dialog.hasAttribute('open')).toBe(false);
  });

  it('exports and imports a .gardenbeaver ZIP archive via ContextChip menu preserving SiteBase, scenarios, and binary assets', async () => {
    const originalCreateObjectUrl = URL.createObjectURL;
    const originalRevokeObjectUrl = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:archive-download');
    URL.revokeObjectURL = vi.fn();

    try {
      const { container } = render(<App />);

      // Open ContextChip menu and trigger Export .gardenbeaver
      fireEvent.click(screen.getByRole('button', { name: /Manage Design Scenarios/i }));
      const exportBtn = screen.getByRole('button', { name: /Export \.gardenbeaver/i });
      fireEvent.click(exportBtn);

      await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());

      // Prepare an external .gardenbeaver archive with a custom property & binary survey asset
      const surveyBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 7, 8, 9]);
      await saveAssetBlob(
        'imported-survey-1',
        new Blob([surveyBytes], { type: 'image/png' }),
      );
      const archiveBytes = await exportProjectArchiveBytes({
        site: {
          ...INITIAL_SITE_BASE,
          propertyName: '415 Birchwood Way',
          propertySurvey: {
            assetId: 'imported-survey-1',
            fileName: 'birchwood-plat.png',
            mimeType: 'image/png',
            sourceType: 'image',
            pageCount: 1,
            selectedPage: 1,
            widthPx: 1000,
            heightPx: 1200,
            opacity: 0.7,
            visible: true,
          },
        },
        scenarios: INITIAL_SCENARIOS,
        activeScenarioId: INITIAL_SCENARIOS[1]!.id,
        customSpecies: [],
        settings: {
          units: 'metric',
          activeTab: 'planting',
          siteReviewComplete: true,
          snapToGrid: true,
          gridStepFt: 1,
        },
      });
      await clearProjectDb();

      const buffer = archiveBytes.buffer.slice(
        archiveBytes.byteOffset,
        archiveBytes.byteOffset + archiveBytes.byteLength,
      ) as ArrayBuffer;
      const archiveFile = new File([buffer], 'birchwood.gardenbeaver', {
        type: 'application/zip',
      });

      const fileInput = container.querySelector(
        'input[data-testid="import-archive-input"]',
      ) as HTMLInputElement;
      expect(fileInput).toBeInTheDocument();
      fireEvent.change(fileInput, { target: { files: [archiveFile] } });

      await waitFor(() =>
        expect(within(container.querySelector('[data-hud="context-chip"]')!).getByText('415 Birchwood Way')).toBeInTheDocument(),
      );

      // Units switched to metric and active scenario switched to scenario 2
      expect(screen.getByRole('button', { name: /Switch measurement units/i })).toHaveTextContent(
        'm',
      );
      const storedSurvey = await loadAssetBlob('imported-survey-1');
      expect(storedSurvey).not.toBeNull();
    } finally {
      URL.createObjectURL = originalCreateObjectUrl;
      URL.revokeObjectURL = originalRevokeObjectUrl;
    }
  });
});
