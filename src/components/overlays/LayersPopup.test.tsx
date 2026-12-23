import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CANVAS_VIEW_PREFS } from '../../services/appPrefs';
import { FT_TO_M } from '../../utils/units';
import { LayersPopup } from './LayersPopup';

describe('LayersPopup', () => {
  it('shows Coordinate Grid, Sun Map, and Slope Zones overlays on sun-beds and planting, and omits Sun Map on site-review', () => {
    const onChangePrefs = vi.fn();
    const { rerender } = render(
      <LayersPopup
        activeTab="sun-beds"
        prefs={DEFAULT_CANVAS_VIEW_PREFS}
        units="imperial"
        gridStepFt={2}
        onChangePrefs={onChangePrefs}
        onChangeGridStep={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByLabelText('Coordinate Grid')).toBeChecked();
    expect(screen.getByLabelText('Sun Map')).toBeChecked();
    expect(screen.getByLabelText('Slope Zones')).toBeChecked();
    expect(screen.getByLabelText('Plants')).not.toBeChecked();
    expect(screen.getByLabelText('Structures')).not.toBeChecked();
    expect(screen.getByLabelText('Areas')).not.toBeChecked();

    rerender(
      <LayersPopup
        activeTab="planting"
        prefs={DEFAULT_CANVAS_VIEW_PREFS}
        units="imperial"
        gridStepFt={2}
        onChangePrefs={onChangePrefs}
        onChangeGridStep={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Coordinate Grid')).toBeInTheDocument();
    expect(screen.getByLabelText('Sun Map')).toBeInTheDocument();
    expect(screen.getByLabelText('Slope Zones')).toBeInTheDocument();

    rerender(
      <LayersPopup
        activeTab="site-review"
        prefs={DEFAULT_CANVAS_VIEW_PREFS}
        units="imperial"
        gridStepFt={2}
        onChangePrefs={onChangePrefs}
        onChangeGridStep={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Coordinate Grid')).toBeInTheDocument();
    expect(screen.queryByLabelText('Sun Map')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Slope Zones')).toBeInTheDocument();
  });

  it('dispatches toggle patches for overlays and label categories', () => {
    const onChangePrefs = vi.fn();
    render(
      <LayersPopup
        activeTab="sun-beds"
        prefs={DEFAULT_CANVAS_VIEW_PREFS}
        units="imperial"
        gridStepFt={2}
        onChangePrefs={onChangePrefs}
        onChangeGridStep={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByLabelText('Coordinate Grid'));
    expect(onChangePrefs).toHaveBeenCalledWith({ showGrid: false });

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

  it('renders Grid Size presets and custom numeric input for imperial and metric units', () => {
    const onChangeGridStep = vi.fn();
    const { rerender } = render(
      <LayersPopup
        activeTab="sun-beds"
        prefs={DEFAULT_CANVAS_VIEW_PREFS}
        units="imperial"
        gridStepFt={2}
        onChangePrefs={vi.fn()}
        onChangeGridStep={onChangeGridStep}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: '2 ft' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '5 ft' }));
    expect(onChangeGridStep).toHaveBeenCalledWith(5);

    const customInput = screen.getByLabelText('Custom');
    expect(customInput).toHaveValue(2);
    fireEvent.change(customInput, { target: { value: '1.5' } });
    expect(onChangeGridStep).toHaveBeenCalledWith(1.5);

    rerender(
      <LayersPopup
        activeTab="sun-beds"
        prefs={DEFAULT_CANVAS_VIEW_PREFS}
        units="metric"
        gridStepFt={1 / FT_TO_M}
        onChangePrefs={vi.fn()}
        onChangeGridStep={onChangeGridStep}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: '1 m' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '0.5 m' }));
    expect(onChangeGridStep).toHaveBeenLastCalledWith(0.5 / FT_TO_M);
  });
});
