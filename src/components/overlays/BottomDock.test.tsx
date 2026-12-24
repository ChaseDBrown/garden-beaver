import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BottomDock } from './BottomDock';

describe('BottomDock draw-bed line style toggle', () => {
  it('shows Curved and Straight toggle when drawing a bed and updates mode on click', () => {
    const onSetDrawBedSmooth = vi.fn();
    render(
      <BottomDock
        activeTab="sun-beds"
        canvasTool="draw-bed"
        snapToGrid={true}
        draftPointsCount={2}
        drawBedSmooth={true}
        onSetDrawBedSmooth={onSetDrawBedSmooth}
        onTogglePan={vi.fn()}
        onToggleSnap={vi.fn()}
      />,
    );

    const curvedBtn = screen.getByRole('button', { name: 'Curved' });
    const straightBtn = screen.getByRole('button', { name: 'Straight' });
    expect(curvedBtn).toHaveAttribute('aria-pressed', 'true');
    expect(straightBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(straightBtn);
    expect(onSetDrawBedSmooth).toHaveBeenCalledWith(false);

    fireEvent.click(curvedBtn);
    expect(onSetDrawBedSmooth).toHaveBeenCalledWith(true);
  });

  it('does not show Curved/Straight toggle when drawing a cutout', () => {
    render(
      <BottomDock
        activeTab="sun-beds"
        canvasTool="draw-cutout"
        snapToGrid={true}
        draftPointsCount={2}
        drawBedSmooth={true}
        onSetDrawBedSmooth={vi.fn()}
        onTogglePan={vi.fn()}
        onToggleSnap={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Curved' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Straight' })).toBeNull();
  });
});
