import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GardenBed } from '../../types/domain';
import { BedInspectorPopup } from './BedInspectorPopup';

const SAMPLE_BED: GardenBed = {
  id: 'bed-test',
  name: 'Maple Shade Ring',
  vertices: [
    { x: 0, y: 0, smooth: false },
    { x: 12, y: 0, smooth: false },
    { x: 12, y: 12, smooth: false },
    { x: 0, y: 12, smooth: false },
  ],
  cutouts: [
    [
      { x: 4, y: 4 },
      { x: 8, y: 4 },
      { x: 8, y: 8 },
      { x: 4, y: 8 },
    ],
  ],
  mulchType: 'Pine Straw Mulch',
  mulchDepthInches: 3,
  defaultSpacingMode: 'Natural Touch',
};

describe('BedInspectorPopup', () => {
  it('renders canonical HUD attributes, net area, and live mulch estimate in Imperial and Metric', () => {
    const onUpdateBed = vi.fn();
    const { container, rerender } = render(
      <BedInspectorPopup
        bed={SAMPLE_BED}
        units="imperial"
        isCutoutActive={false}
        activeVertexIndex={null}
        onToggleCutout={vi.fn()}
        onDeleteCutout={vi.fn()}
        onToggleVertexSmooth={vi.fn()}
        onDeleteVertex={vi.fn()}
        onUpdateBed={onUpdateBed}
        onDeleteBed={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const popup = container.querySelector('[data-hud="inspector-popup"]');
    expect(popup).toBeInTheDocument();
    expect(popup).toHaveClass('right-popup');

    // Net area: 144 - 16 = 128 sq ft; at 3" depth = 32 cu ft = 1.2 cu yd, 16 bags
    expect(screen.getByText('128 sq ft')).toBeInTheDocument();
    expect(screen.getByText(/1\.2 cu yd · 16 bags/i)).toBeInTheDocument();
    expect(screen.getByText('3"')).toBeInTheDocument();

    rerender(
      <BedInspectorPopup
        bed={SAMPLE_BED}
        units="metric"
        isCutoutActive={false}
        activeVertexIndex={null}
        onToggleCutout={vi.fn()}
        onDeleteCutout={vi.fn()}
        onToggleVertexSmooth={vi.fn()}
        onDeleteVertex={vi.fn()}
        onUpdateBed={onUpdateBed}
        onDeleteBed={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('11.9 m²')).toBeInTheDocument();
    expect(screen.getByText(/0\.91 m³ · 16 bags/i)).toBeInTheDocument();
    expect(screen.getByText('7.6 cm')).toBeInTheDocument();
  });

  it('edits bed name, Spacing Mode, moisture override, mulch note, and depth in 0.5" steps', () => {
    const onUpdateBed = vi.fn();
    render(
      <BedInspectorPopup
        bed={SAMPLE_BED}
        units="imperial"
        isCutoutActive={false}
        activeVertexIndex={null}
        onToggleCutout={vi.fn()}
        onDeleteCutout={vi.fn()}
        onToggleVertexSmooth={vi.fn()}
        onDeleteVertex={vi.fn()}
        onUpdateBed={onUpdateBed}
        onDeleteBed={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText('Bed Name'), {
      target: { value: 'Front Pollinator Curve' },
    });
    expect(onUpdateBed).toHaveBeenCalledWith('bed-test', { name: 'Front Pollinator Curve' });

    fireEvent.change(screen.getByLabelText('Default Spacing Mode'), {
      target: { value: 'Massing Drift' },
    });
    expect(onUpdateBed).toHaveBeenCalledWith('bed-test', { defaultSpacingMode: 'Massing Drift' });

    fireEvent.change(screen.getByLabelText('Soil Moisture Override'), {
      target: { value: 'Wet' },
    });
    expect(onUpdateBed).toHaveBeenCalledWith('bed-test', { moistureOverride: 'Wet' });

    fireEvent.change(screen.getByLabelText('Soil Moisture Override'), {
      target: { value: '' },
    });
    expect(onUpdateBed).toHaveBeenCalledWith('bed-test', { moistureOverride: undefined });

    fireEvent.change(screen.getByLabelText('Mulch / Edging Note'), {
      target: { value: 'River Rock Border' },
    });
    expect(onUpdateBed).toHaveBeenCalledWith('bed-test', { mulchType: 'River Rock Border' });

    const depthSlider = screen.getByLabelText('Mulch Depth');
    expect(depthSlider).toHaveAttribute('min', '0.5');
    expect(depthSlider).toHaveAttribute('max', '8');
    expect(depthSlider).toHaveAttribute('step', '0.5');
    fireEvent.change(depthSlider, { target: { value: '4.5' } });
    expect(onUpdateBed).toHaveBeenCalledWith('bed-test', { mulchDepthInches: 4.5 });
  });

  it('triggers cutout authoring/removal, vertex actions, bed deletion, and close', () => {
    const onToggleCutout = vi.fn();
    const onDeleteCutout = vi.fn();
    const onToggleVertexSmooth = vi.fn();
    const onDeleteVertex = vi.fn();
    const onDeleteBed = vi.fn();
    const onClose = vi.fn();

    render(
      <BedInspectorPopup
        bed={SAMPLE_BED}
        units="imperial"
        isCutoutActive={false}
        activeVertexIndex={1}
        onToggleCutout={onToggleCutout}
        onDeleteCutout={onDeleteCutout}
        onToggleVertexSmooth={onToggleVertexSmooth}
        onDeleteVertex={onDeleteVertex}
        onUpdateBed={vi.fn()}
        onDeleteBed={onDeleteBed}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Add Cutout/i }));
    expect(onToggleCutout).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Remove cutout 1/i }));
    expect(onDeleteCutout).toHaveBeenCalledWith('bed-test', 0);

    fireEvent.click(screen.getByRole('button', { name: /Make Curved|Make Sharp/i }));
    expect(onToggleVertexSmooth).toHaveBeenCalledWith('bed-test', 1);

    fireEvent.click(screen.getByRole('button', { name: /Delete Vertex/i }));
    expect(onDeleteVertex).toHaveBeenCalledWith('bed-test', 1);

    fireEvent.click(screen.getByRole('button', { name: 'Delete garden bed' }));
    expect(onDeleteBed).toHaveBeenCalledWith('bed-test');

    fireEvent.click(screen.getByRole('button', { name: 'Close bed inspector' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
