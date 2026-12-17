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
});
