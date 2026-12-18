import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INITIAL_SITE_BASE } from '../../data/sampleSite';
import { SiteFixtureInspector } from './SiteFixtureInspector';

describe('SiteFixtureInspector', () => {
  it('edits Obstacle name, category, height, shadow/clearance flags, custom color with reset, and deletes', () => {
    const onUpdateObstacle = vi.fn();
    const onDeleteObstacle = vi.fn();
    const house = INITIAL_SITE_BASE.obstacles[0]!;

    const { rerender } = render(
      <SiteFixtureInspector
        selectedItem={{ kind: 'obstacle', id: house.id }}
        obstacles={[house]}
        existingFeatures={INITIAL_SITE_BASE.existingFeatures}
        units="imperial"
        onUpdateObstacle={onUpdateObstacle}
        onDeleteObstacle={onDeleteObstacle}
        onUpdateExisting={vi.fn()}
        onDeleteExisting={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Fixture Name/i), {
      target: { value: 'Main House & Garage' },
    });
    expect(onUpdateObstacle).toHaveBeenCalledWith(house.id, { name: 'Main House & Garage' });

    fireEvent.change(screen.getByLabelText(/Category/i), { target: { value: 'porch' } });
    expect(onUpdateObstacle).toHaveBeenCalledWith(house.id, expect.objectContaining({ kind: 'porch' }));

    fireEvent.change(screen.getByLabelText(/Height/i), { target: { value: '18' } });
    expect(onUpdateObstacle).toHaveBeenCalledWith(
      house.id,
      expect.objectContaining({ heightFt: 18 }),
    );

    fireEvent.click(screen.getByLabelText(/Casts shadows/i));
    expect(onUpdateObstacle).toHaveBeenCalledWith(house.id, { castsShadow: false });

    fireEvent.click(screen.getByLabelText(/foundation clearance/i));
    expect(onUpdateObstacle).toHaveBeenCalledWith(
      house.id,
      expect.objectContaining({ isFoundation: false }),
    );

    fireEvent.click(screen.getByLabelText(/hardscape clearance/i));
    expect(onUpdateObstacle).toHaveBeenCalledWith(
      house.id,
      expect.objectContaining({ isHardscape: true, isFoundation: false }),
    );

    fireEvent.click(screen.getByRole('button', { name: /Set color to Charcoal/i }));
    expect(onUpdateObstacle).toHaveBeenCalledWith(house.id, { color: '#545E5A' });

    // Re-render with color applied to verify Reset button
    rerender(
      <SiteFixtureInspector
        selectedItem={{ kind: 'obstacle', id: house.id }}
        obstacles={[{ ...house, color: '#545E5A' }]}
        existingFeatures={INITIAL_SITE_BASE.existingFeatures}
        units="imperial"
        onUpdateObstacle={onUpdateObstacle}
        onDeleteObstacle={onDeleteObstacle}
        onUpdateExisting={vi.fn()}
        onDeleteExisting={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Reset fixture color/i }));
    expect(onUpdateObstacle).toHaveBeenCalledWith(house.id, { color: undefined });

    fireEvent.click(screen.getByRole('button', { name: /Delete Fixture/i }));
    expect(onDeleteObstacle).toHaveBeenCalledWith(house.id);
  });

  it('edits Existing Feature name, Vertical Stratum, light transmission, canopy/trunk/height, wireframe color, and deletes', () => {
    const onUpdateExisting = vi.fn();
    const onDeleteExisting = vi.fn();
    const maple = INITIAL_SITE_BASE.existingFeatures[0]!;

    render(
      <SiteFixtureInspector
        selectedItem={{ kind: 'existing', id: maple.id }}
        obstacles={INITIAL_SITE_BASE.obstacles}
        existingFeatures={[maple]}
        units="imperial"
        onUpdateObstacle={vi.fn()}
        onDeleteObstacle={vi.fn()}
        onUpdateExisting={onUpdateExisting}
        onDeleteExisting={onDeleteExisting}
        onClose={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText(/^Name$/i), { target: { value: 'Heritage Red Maple' } });
    expect(onUpdateExisting).toHaveBeenCalledWith(maple.id, { name: 'Heritage Red Maple' });

    fireEvent.change(screen.getByLabelText(/Vertical Stratum/i), { target: { value: 'Shrub' } });
    expect(onUpdateExisting).toHaveBeenCalledWith(maple.id, {
      stratum: 'Shrub',
      kind: 'shrub',
    });

    fireEvent.change(screen.getByLabelText(/Light Transmission/i), {
      target: { value: 'Full Shade' },
    });
    expect(onUpdateExisting).toHaveBeenCalledWith(maple.id, { transmission: 'Full Shade' });

    fireEvent.change(screen.getByLabelText(/Canopy Radius/i), { target: { value: '16' } });
    expect(onUpdateExisting).toHaveBeenCalledWith(maple.id, { canopyRadiusFt: 16 });

    fireEvent.change(screen.getByLabelText(/Trunk Radius/i), { target: { value: '2.1' } });
    expect(onUpdateExisting).toHaveBeenCalledWith(maple.id, { trunkRadiusFt: 2.1 });

    fireEvent.click(screen.getByRole('button', { name: /Set wireframe color to Deep Pine/i }));
    expect(onUpdateExisting).toHaveBeenCalledWith(maple.id, { color: '#376148' });

    fireEvent.click(screen.getByRole('button', { name: /Delete Existing Planting/i }));
    expect(onDeleteExisting).toHaveBeenCalledWith(maple.id);
  });

  it('edits Slope Zone name, steepness, drainage, downslope direction, notes, and deletes', () => {
    const onUpdateSlopeZone = vi.fn();
    const onDeleteSlopeZone = vi.fn();
    const zone = INITIAL_SITE_BASE.slopeZones[0]!;

    render(
      <SiteFixtureInspector
        selectedItem={{ kind: 'slope-zone', id: zone.id }}
        obstacles={INITIAL_SITE_BASE.obstacles}
        existingFeatures={INITIAL_SITE_BASE.existingFeatures}
        slopeZones={[zone]}
        units="imperial"
        onUpdateObstacle={vi.fn()}
        onDeleteObstacle={vi.fn()}
        onUpdateExisting={vi.fn()}
        onDeleteExisting={vi.fn()}
        onUpdateSlopeZone={onUpdateSlopeZone}
        onDeleteSlopeZone={onDeleteSlopeZone}
        onClose={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Zone Name/i), {
      target: { value: 'Sunny Front Grade' },
    });
    expect(onUpdateSlopeZone).toHaveBeenCalledWith(zone.id, { name: 'Sunny Front Grade' });

    fireEvent.change(screen.getByLabelText(/Steepness/i), { target: { value: 'Moderate' } });
    expect(onUpdateSlopeZone).toHaveBeenCalledWith(zone.id, { steepness: 'Moderate' });

    fireEvent.change(screen.getByLabelText(/Drainage/i), { target: { value: 'Dry' } });
    expect(onUpdateSlopeZone).toHaveBeenCalledWith(zone.id, { drainage: 'Dry' });

    fireEvent.change(screen.getByLabelText(/Downslope Direction/i), { target: { value: '225' } });
    expect(onUpdateSlopeZone).toHaveBeenCalledWith(zone.id, { flowAngleDeg: 225 });

    fireEvent.change(screen.getByLabelText(/Notes/i), {
      target: { value: 'Sandy berm near curb.' },
    });
    expect(onUpdateSlopeZone).toHaveBeenCalledWith(zone.id, { notes: 'Sandy berm near curb.' });

    fireEvent.click(screen.getByRole('button', { name: /Delete Slope Zone/i }));
    expect(onDeleteSlopeZone).toHaveBeenCalledWith(zone.id);
  });

  it('toggles Wrap label and resets custom label position for non-fence Obstacles and Existing Features', () => {
    const onUpdateObstacle = vi.fn();
    const onUpdateExisting = vi.fn();
    const house = INITIAL_SITE_BASE.obstacles[0]!;
    const fence = INITIAL_SITE_BASE.obstacles.find((o) => o.kind === 'fence')!;
    const maple = INITIAL_SITE_BASE.existingFeatures[0]!;

    const { rerender } = render(
      <SiteFixtureInspector
        selectedItem={{ kind: 'obstacle', id: house.id }}
        obstacles={[house, fence]}
        existingFeatures={[maple]}
        units="imperial"
        onUpdateObstacle={onUpdateObstacle}
        onDeleteObstacle={vi.fn()}
        onUpdateExisting={onUpdateExisting}
        onDeleteExisting={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const wrapCheckbox = screen.getByLabelText(/Wrap label/i);
    expect(wrapCheckbox).not.toBeChecked();
    expect(screen.queryByRole('button', { name: /Reset label position/i })).not.toBeInTheDocument();

    fireEvent.click(wrapCheckbox);
    expect(onUpdateObstacle).toHaveBeenCalledWith(house.id, { wrapLabel: true });

    // With labelOffset set, Reset label position appears and clears offset
    rerender(
      <SiteFixtureInspector
        selectedItem={{ kind: 'obstacle', id: house.id }}
        obstacles={[{ ...house, wrapLabel: true, labelOffset: { x: 4, y: -2 } }, fence]}
        existingFeatures={[maple]}
        units="imperial"
        onUpdateObstacle={onUpdateObstacle}
        onDeleteObstacle={vi.fn()}
        onUpdateExisting={onUpdateExisting}
        onDeleteExisting={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByLabelText(/Wrap label/i)).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /Reset label position/i }));
    expect(onUpdateObstacle).toHaveBeenCalledWith(house.id, { labelOffset: undefined });

    // Fences omit label controls
    rerender(
      <SiteFixtureInspector
        selectedItem={{ kind: 'obstacle', id: fence.id }}
        obstacles={[house, fence]}
        existingFeatures={[maple]}
        units="imperial"
        onUpdateObstacle={onUpdateObstacle}
        onDeleteObstacle={vi.fn()}
        onUpdateExisting={onUpdateExisting}
        onDeleteExisting={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText(/Wrap label/i)).not.toBeInTheDocument();

    // Existing Feature supports Wrap label and Reset label position
    rerender(
      <SiteFixtureInspector
        selectedItem={{ kind: 'existing', id: maple.id }}
        obstacles={[house, fence]}
        existingFeatures={[{ ...maple, labelOffset: { x: 2, y: 3 } }]}
        units="imperial"
        onUpdateObstacle={onUpdateObstacle}
        onDeleteObstacle={vi.fn()}
        onUpdateExisting={onUpdateExisting}
        onDeleteExisting={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText(/Wrap label/i));
    expect(onUpdateExisting).toHaveBeenCalledWith(maple.id, { wrapLabel: true });
    fireEvent.click(screen.getByRole('button', { name: /Reset label position/i }));
    expect(onUpdateExisting).toHaveBeenCalledWith(maple.id, { labelOffset: undefined });
  });
});
