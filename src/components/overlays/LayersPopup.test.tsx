import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CANVAS_VIEW_PREFS } from '../../services/canvasViewPrefs';
import { LayersPopup } from './LayersPopup';

describe('LayersPopup', () => {
  it('shows Sun Map and Slope Zones overlays on sun-beds and planting, and omits Sun Map on site-review', () => {
    const onChangePrefs = vi.fn();
    const { rerender } = render(
      <LayersPopup
        activeTab="sun-beds"
        prefs={DEFAULT_CANVAS_VIEW_PREFS}
        onChangePrefs={onChangePrefs}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByLabelText('Sun Map')).toBeChecked();
    expect(screen.getByLabelText('Slope Zones')).toBeChecked();
    expect(screen.getByLabelText('Plants')).not.toBeChecked();
    expect(screen.getByLabelText('Structures')).not.toBeChecked();
    expect(screen.getByLabelText('Areas')).not.toBeChecked();

    rerender(
      <LayersPopup
        activeTab="planting"
        prefs={DEFAULT_CANVAS_VIEW_PREFS}
        onChangePrefs={onChangePrefs}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Sun Map')).toBeInTheDocument();
    expect(screen.getByLabelText('Slope Zones')).toBeInTheDocument();

    rerender(
      <LayersPopup
        activeTab="site-review"
        prefs={DEFAULT_CANVAS_VIEW_PREFS}
        onChangePrefs={onChangePrefs}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText('Sun Map')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Slope Zones')).toBeInTheDocument();
  });

  it('dispatches toggle patches for overlays and label categories', () => {
    const onChangePrefs = vi.fn();
    render(
      <LayersPopup
        activeTab="sun-beds"
        prefs={DEFAULT_CANVAS_VIEW_PREFS}
        onChangePrefs={onChangePrefs}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByLabelText('Sun Map'));
    expect(onChangePrefs).toHaveBeenCalledWith({ showSunMap: false });

    fireEvent.click(screen.getByLabelText('Slope Zones'));
    expect(onChangePrefs).toHaveBeenCalledWith({ showSlopeZones: false });

    fireEvent.click(screen.getByLabelText('Plants'));
    expect(onChangePrefs).toHaveBeenCalledWith({ showPlantLabels: true });

    fireEvent.click(screen.getByLabelText('Structures'));
    expect(onChangePrefs).toHaveBeenCalledWith({ showStructureLabels: true });

    fireEvent.click(screen.getByLabelText('Areas'));
    expect(onChangePrefs).toHaveBeenCalledWith({ showAreaLabels: true });
  });
});
