import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import { useProjectState } from './useProjectState';

describe('sampleSite and useProjectState', () => {
  it('defines canonical SiteBase and DesignScenarios matching GLOSSARY terminology', () => {
    expect(INITIAL_SITE_BASE.propertyName).toBe('742 Maplewood Residence');
    expect(INITIAL_SITE_BASE.obstacles.length).toBeGreaterThanOrEqual(8);
    expect(INITIAL_SITE_BASE.existingFeatures.length).toBeGreaterThanOrEqual(5);
    expect(INITIAL_SITE_BASE.slopeZones.map((z) => z.drainage)).toEqual(['Average', 'Wet']);
    expect(INITIAL_SCENARIOS.length).toBeGreaterThanOrEqual(2);
    expect(INITIAL_SCENARIOS[1]?.featureStatuses['west-cypress-screen']).toBe('Remove');
  });

  it('manages workflow mode, scenario switching, units, grid snap, and pan tool cleanly', () => {
    const { result } = renderHook(() => useProjectState());

    expect(result.current.units).toBe('imperial');
    expect(result.current.snapToGrid).toBe(true);
    expect(result.current.activeTab).toBe('sun-beds');
    expect(result.current.siteReviewComplete).toBe(true);
    expect(result.current.canvasTool).toBe('select');
    expect(result.current.activeScenario.id).toBe(INITIAL_SCENARIOS[0]!.id);

    act(() => {
      result.current.toggleUnits();
      result.current.toggleSnapToGrid();
      result.current.setCanvasTool('pan');
      result.current.setActiveTab('planting');
      result.current.selectScenario(INITIAL_SCENARIOS[1]!.id);
    });

    expect(result.current.units).toBe('metric');
    expect(result.current.snapToGrid).toBe(false);
    expect(result.current.canvasTool).toBe('pan');
    expect(result.current.activeTab).toBe('planting');
    expect(result.current.activeScenario.id).toBe(INITIAL_SCENARIOS[1]!.id);
    // SiteBase remains shared and unmodified across scenario switches
    expect(result.current.site.existingFeatures.length).toBe(INITIAL_SITE_BASE.existingFeatures.length);
  });

  it('authors new curved Garden Beds, edits metadata, reshapes/toggles/inserts/deletes vertices, and punches cutouts', () => {
    const { result } = renderHook(() => useProjectState());
    const initialCount = result.current.activeScenario.gardenBeds.length;

    // 1. Draw a new 4-point Garden Bed
    act(() => {
      result.current.setCanvasTool('draw-bed');
      result.current.addDraftPoint({ x: 10, y: 10 });
      result.current.addDraftPoint({ x: 24, y: 10 });
      result.current.addDraftPoint({ x: 24, y: 20 });
      result.current.addDraftPoint({ x: 10, y: 20 });
      result.current.finishDraft();
    });

    expect(result.current.canvasTool).toBe('select');
    expect(result.current.draftPoints).toEqual([]);
    expect(result.current.activeScenario.gardenBeds.length).toBe(initialCount + 1);
    const createdId = result.current.selectedBedId;
    expect(createdId).toBeTruthy();

    const createdBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(createdBed.vertices).toHaveLength(4);
    expect(createdBed.vertices.every((v) => v.smooth)).toBe(true);
    expect(createdBed.defaultSpacingMode).toBe('Natural Touch');
    expect(createdBed.mulchDepthInches).toBe(3);

    // 2. Update bed metadata
    act(() => {
      result.current.updateBed(createdId!, {
        name: 'East Pollinator Border',
        defaultSpacingMode: 'Massing Drift',
        moistureOverride: 'Dry',
        mulchType: 'Pine Straw',
        mulchDepthInches: 4.5,
      });
    });

    const updatedBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(updatedBed.name).toBe('East Pollinator Border');
    expect(updatedBed.defaultSpacingMode).toBe('Massing Drift');
    expect(updatedBed.moistureOverride).toBe('Dry');
    expect(updatedBed.mulchType).toBe('Pine Straw');
    expect(updatedBed.mulchDepthInches).toBe(4.5);

    // 3. Move vertex, toggle smooth/sharp, insert midpoint vertex, delete vertex (guards >= 3)
    act(() => {
      result.current.moveBedVertex(createdId!, 1, { x: 26, y: 12 });
      result.current.toggleBedVertexSmooth(createdId!, 1);
      result.current.insertBedVertex(createdId!, 1, { x: 25, y: 16 });
    });

    let editedBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(editedBed.vertices).toHaveLength(5);
    expect(editedBed.vertices[1]).toEqual({ x: 26, y: 12, smooth: false });
    expect(editedBed.vertices[2]).toEqual({ x: 25, y: 16, smooth: true });

    act(() => {
      result.current.deleteBedVertex(createdId!, 2);
      result.current.deleteBedVertex(createdId!, 2);
      // Should refuse deleting below 3 vertices
      result.current.deleteBedVertex(createdId!, 0);
    });
    editedBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(editedBed.vertices).toHaveLength(3);

    // 4. Punch an interior cutout, reshape a cutout vertex, then remove cutout
    act(() => {
      result.current.setCanvasTool('draw-cutout');
      result.current.addDraftPoint({ x: 14, y: 13 });
      result.current.addDraftPoint({ x: 18, y: 13 });
      result.current.addDraftPoint({ x: 18, y: 17 });
      result.current.addDraftPoint({ x: 14, y: 17 });
      result.current.finishDraft();
    });

    expect(result.current.canvasTool).toBe('select');
    editedBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(editedBed.cutouts).toHaveLength(1);

    act(() => {
      result.current.moveBedCutoutVertex(createdId!, 0, 1, { x: 19, y: 13 });
    });
    editedBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(editedBed.cutouts[0]?.[1]).toEqual({ x: 19, y: 13 });

    act(() => {
      result.current.deleteBedCutout(createdId!, 0);
    });
    editedBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(editedBed.cutouts).toHaveLength(0);

    // 5. Tab switch clears selection & draft; deleteBed removes the bed
    act(() => {
      result.current.setCanvasTool('draw-bed');
      result.current.addDraftPoint({ x: 2, y: 2 });
      result.current.setActiveTab('planting');
    });
    expect(result.current.selectedBedId).toBeNull();
    expect(result.current.draftPoints).toEqual([]);
    expect(result.current.canvasTool).toBe('select');

    act(() => {
      result.current.setActiveTab('sun-beds');
      result.current.selectBed(createdId!);
      result.current.deleteBed(createdId!);
    });
    expect(result.current.selectedBedId).toBeNull();
    expect(result.current.activeScenario.gardenBeds.some((b) => b.id === createdId)).toBe(false);
  });
});
