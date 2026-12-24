import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BedHandlesLayer } from './BedsLayer';

describe('BedHandlesLayer draft preview', () => {
  it('renders smooth circles, sharp squares, and a live path preview when drawing a bed', () => {
    const { container } = render(
      <svg>
        <BedHandlesLayer
          selectedBed={null}
          activeTab="sun-beds"
          canvasTool="draw-bed"
          draftPoints={[
            { x: 0, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 10 },
          ]}
          draftPointSmooth={[true, false, false]}
          drawBedSmooth={false}
          hoverWorld={{ x: 0, y: 10 }}
          activeVertexIndex={null}
          onStartVertexDrag={vi.fn()}
          onInsertBedVertex={vi.fn()}
          onDeleteBedVertex={vi.fn()}
          onStartCutoutDrag={vi.fn()}
          onDeleteBedCutout={vi.fn()}
        />
      </svg>,
    );

    const draftGroup = container.querySelector('[data-layer="draft-polygon"]')!;
    expect(draftGroup).not.toBeNull();
    // Live outline uses <path> with a quadratic curve (Q) for the smooth vertex and line segments (L) for sharp corners
    const previewPath = draftGroup.querySelector('path');
    expect(previewPath).not.toBeNull();
    expect(previewPath?.getAttribute('d')).toContain('Q');
    expect(previewPath?.getAttribute('d')).toContain('L');

    expect(draftGroup.querySelectorAll('[data-draft-vertex-style="smooth"]')).toHaveLength(1);
    expect(draftGroup.querySelectorAll('[data-draft-vertex-style="sharp"]')).toHaveLength(2);
    expect(draftGroup.querySelector('circle[data-draft-vertex-style="smooth"]')).not.toBeNull();
    expect(draftGroup.querySelectorAll('rect[data-draft-vertex-style="sharp"]')).toHaveLength(2);
  });

  it('keeps straight-only path with no curves when all draft vertices and hover are straight', () => {
    const { container } = render(
      <svg>
        <BedHandlesLayer
          selectedBed={null}
          activeTab="sun-beds"
          canvasTool="draw-bed"
          draftPoints={[
            { x: 0, y: 0 },
            { x: 10, y: 0 },
          ]}
          draftPointSmooth={[false, false]}
          drawBedSmooth={false}
          hoverWorld={{ x: 10, y: 10 }}
          activeVertexIndex={null}
          onStartVertexDrag={vi.fn()}
          onInsertBedVertex={vi.fn()}
          onDeleteBedVertex={vi.fn()}
          onStartCutoutDrag={vi.fn()}
          onDeleteBedCutout={vi.fn()}
        />
      </svg>,
    );

    const previewPath = container.querySelector('[data-layer="draft-polygon"] path');
    expect(previewPath).not.toBeNull();
    expect(previewPath?.getAttribute('d')).not.toContain('Q');
    expect(previewPath?.getAttribute('d')).toContain('L');
  });

  it('keeps straight polyline preview for draw-cutout', () => {
    const { container } = render(
      <svg>
        <BedHandlesLayer
          selectedBed={null}
          activeTab="sun-beds"
          canvasTool="draw-cutout"
          draftPoints={[
            { x: 2, y: 2 },
            { x: 8, y: 2 },
            { x: 8, y: 8 },
          ]}
          hoverWorld={null}
          activeVertexIndex={null}
          onStartVertexDrag={vi.fn()}
          onInsertBedVertex={vi.fn()}
          onDeleteBedVertex={vi.fn()}
          onStartCutoutDrag={vi.fn()}
          onDeleteBedCutout={vi.fn()}
        />
      </svg>,
    );

    const draftGroup = container.querySelector('[data-layer="draft-polygon"]')!;
    expect(draftGroup.querySelector('polyline')).not.toBeNull();
    expect(draftGroup.querySelector('path')).toBeNull();
  });
});
