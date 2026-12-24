import { describe, expect, it, vi } from 'vitest';
import { buildSpeciesMap } from '../data/plantCatalog';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import {
  buildPlantingPlanPngFileName,
  renderPlantingPlanPngBlob,
  serializeArchitecturalSvg,
} from './plantingPlanExport';

describe('Planting Plan Export Helpers', () => {
  it('resolves CSS custom properties when serializing architectural SVG for standalone rasterization', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 80 110');
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('font-family', 'var(--font-mono)');
    text.setAttribute('fill', 'var(--ink-primary)');
    text.textContent = 'ECH';
    svg.appendChild(text);

    const markup = serializeArchitecturalSvg(svg);
    expect(markup).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(markup).not.toContain('var(--font-mono)');
    expect(markup).not.toContain('var(--ink-primary)');
    expect(markup).toContain('JetBrains Mono');
    expect(markup).toContain('#1c3429');
  });

  it('formats clean PNG filenames from property and scenario names', () => {
    expect(
      buildPlantingPlanPngFileName('742 Maplewood Residence', 'Pollinator Front & Shade Ring'),
    ).toBe('742-maplewood-residence-pollinator-front-shade-ring.png');
  });

  it('rasterizes architectural SVG and sheet metadata to a high-res PNG Blob', async () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 80 110');

    const fillRect = vi.fn();
    const strokeRect = vi.fn();
    const fillText = vi.fn();
    const drawImage = vi.fn();
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        fillRect,
        strokeRect,
        fillText,
        drawImage,
      } as unknown as CanvasRenderingContext2D);

    const toBlobSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((cb) => {
        cb(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }));
      });

    const originalCreateObjectUrl = URL.createObjectURL;
    const originalRevokeObjectUrl = URL.revokeObjectURL;
    const createObjectURLMock = vi.fn(() => 'blob:mock-svg-url');
    const revokeObjectURLMock = vi.fn();
    URL.createObjectURL = createObjectURLMock;
    URL.revokeObjectURL = revokeObjectURLMock;

    const originalImage = globalThis.Image;
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    try {
      const speciesMap = buildSpeciesMap();
      const createdCanvases: HTMLCanvasElement[] = [];
      const origCreateElement = document.createElement.bind(document);
      const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation(((
        tagName: string,
        options?: ElementCreationOptions,
      ) => {
        const el = origCreateElement(tagName, options);
        if (tagName.toLowerCase() === 'canvas') {
          createdCanvases.push(el as HTMLCanvasElement);
        }
        return el;
      }) as typeof document.createElement);

      try {
        const baseScenario = INITIAL_SCENARIOS[0]!;
        const pngBlob = await renderPlantingPlanPngBlob(svg, {
          site: INITIAL_SITE_BASE,
          scenario: baseScenario,
          speciesMap,
          units: 'imperial',
          targetWidthPx: 1600,
        });

        expect(pngBlob.type).toBe('image/png');
        expect(pngBlob.size).toBe(4);
        expect(drawImage).toHaveBeenCalledTimes(1);
        expect(fillText).toHaveBeenCalledWith(
          expect.stringContaining('742 Maplewood Residence'),
          48,
          82,
        );
        expect(revokeObjectURLMock).toHaveBeenCalledWith('blob:mock-svg-url');

        // Verify ALL rows (> 6 species) are rendered in an embedded table without truncation
        fillText.mockClear();
        const allSpecies = Array.from(speciesMap.values()).slice(0, 10);
        const bedId = baseScenario.gardenBeds[0]!.id;
        const removedFeature = INITIAL_SITE_BASE.existingFeatures[0]!;
        const manyScenario = {
          ...baseScenario,
          featureStatuses: {
            ...baseScenario.featureStatuses,
            [removedFeature.id]: 'Remove' as const,
          },
          plantPlacements: allSpecies.map((sp, i) => ({
            id: `pl-many-${i}`,
            bedId,
            speciesId: sp.id,
            x: 10 + i * 2,
            y: 20,
          })),
        };

        await renderPlantingPlanPngBlob(svg, {
          site: INITIAL_SITE_BASE,
          scenario: manyScenario,
          speciesMap,
          units: 'metric',
          targetWidthPx: 1600,
        });

        const renderedTexts = fillText.mock.calls.map((c) => String(c[0]));
        for (const header of ['Code', 'Plant', 'Stratum', 'Qty', 'Spread', 'Spacing', 'Sun', 'Beds']) {
          expect(renderedTexts).toContain(header);
        }
        for (const sp of allSpecies) {
          expect(renderedTexts.some((t) => t.includes(sp.commonName))).toBe(true);
        }
        expect(renderedTexts.some((t) => t.includes('m³'))).toBe(true);
        expect(renderedTexts.some((t) => t.includes(removedFeature.name))).toBe(true);

        // Canvas height grows when more rows are added vs empty scenario
        fillText.mockClear();
        await renderPlantingPlanPngBlob(svg, {
          site: INITIAL_SITE_BASE,
          scenario: { ...baseScenario, plantPlacements: [] },
          speciesMap,
          units: 'imperial',
          targetWidthPx: 1600,
        });
        const manyCanvas = createdCanvases[1]!;
        const emptyCanvas = createdCanvases[2]!;
        expect(manyCanvas.height).toBeGreaterThan(emptyCanvas.height + 200);
      } finally {
        createElementSpy.mockRestore();
      }
    } finally {
      globalThis.Image = originalImage;
      getContextSpy.mockRestore();
      toBlobSpy.mockRestore();
      URL.createObjectURL = originalCreateObjectUrl;
      URL.revokeObjectURL = originalRevokeObjectUrl;
    }
  });
});
