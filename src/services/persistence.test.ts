import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import type { DesignScenario, SiteBase } from '../types/domain';
import {
  createIndexedDbStorageAdapter,
  createMemoryStorageAdapter,
  type StorageAdapter,
} from './persistence';
import { createProjectStorage } from './projectStorage';

function makeTestDbName(suffix: string): string {
  return `garden-beaver-test-${suffix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

describe.each<{ name: string; createAdapter: (suffix: string) => StorageAdapter }>([
  {
    name: 'IndexedDB adapter',
    createAdapter: (suffix) => createIndexedDbStorageAdapter(makeTestDbName(suffix)),
  },
  {
    name: 'In-memory adapter',
    createAdapter: () => createMemoryStorageAdapter(),
  },
])('Project & Binary Asset Persistence ($name)', ({ createAdapter }) => {
  it('returns null when loading from an empty store', async () => {
    const storage = createProjectStorage(createAdapter('empty'));
    const loaded = await storage.loadProject();
    expect(loaded).toBeNull();
  });

  it('round-trips SiteBase, multiple DesignScenarios, activeScenarioId, and custom settings', async () => {
    const storage = createProjectStorage(createAdapter('roundtrip'));
    const customScenario: DesignScenario = {
      ...INITIAL_SCENARIOS[0]!,
      id: 'scenario-custom-1',
      name: 'Rain Garden Trial',
      gardenBeds: [
        {
          id: 'bed-1',
          name: 'Swale Border',
          vertices: [
            { x: 10, y: 10, smooth: true },
            { x: 24, y: 10, smooth: false },
            { x: 24, y: 20, smooth: true },
          ],
          cutouts: [],
          mulchType: 'Shredded Hardwood',
          mulchDepthInches: 3,
          defaultSpacingMode: 'Natural Touch',
        },
      ],
    };

    const siteWithSurvey: SiteBase = {
      ...INITIAL_SITE_BASE,
      propertyName: '88 Oak Ridge',
      propertySurvey: {
        assetId: 'survey-asset-1',
        fileName: 'plat.pdf',
        mimeType: 'image/png',
        sourceType: 'pdf',
        pageCount: 2,
        selectedPage: 2,
        widthPx: 2000,
        heightPx: 2600,
        opacity: 0.65,
        visible: true,
      },
      sitePhotos: [
        ...INITIAL_SITE_BASE.sitePhotos,
        {
          id: 'photo-upload-1',
          title: 'South Porch View',
          position: { x: 30, y: 78 },
          headingDeg: 18,
          fovDeg: 56,
          exifDetected: true,
          capturedNote: 'Morning sun across front border',
          extractedInsights: [],
          assetId: 'photo-asset-1',
          fileName: 'IMG_1024.jpg',
          mimeType: 'image/jpeg',
        },
      ],
    };

    await storage.saveProject({
      site: siteWithSurvey,
      scenarios: [customScenario, INITIAL_SCENARIOS[1]!],
      activeScenarioId: 'scenario-custom-1',
      settings: {
        units: 'metric',
        activeTab: 'site-review',
        siteReviewComplete: false,
        snapToGrid: false,
        gridStepFt: 0.5,
      },
    });
    const reloaded = await storage.loadProject();

    expect(reloaded).not.toBeNull();
    expect(reloaded?.site.propertyName).toBe('88 Oak Ridge');
    expect(reloaded?.site.propertySurvey?.selectedPage).toBe(2);
    expect(reloaded?.site.sitePhotos.find((p) => p.id === 'photo-upload-1')?.capturedNote).toBe(
      'Morning sun across front border',
    );
    expect(reloaded?.scenarios).toHaveLength(2);
    expect(reloaded?.scenarios[0]?.gardenBeds[0]?.name).toBe('Swale Border');
    expect(reloaded?.activeScenarioId).toBe('scenario-custom-1');
    expect(reloaded?.settings.units).toBe('metric');
    expect(reloaded?.settings.siteReviewComplete).toBe(false);
    expect(reloaded?.settings.snapToGrid).toBe(false);
  });

  it('stores and reloads binary survey and photo Blobs without base64 bloat', async () => {
    const storage = createProjectStorage(createAdapter('blobs'));
    const binaryBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5]);
    const originalBlob = new Blob([binaryBytes], { type: 'image/png' });

    await storage.saveAsset('asset-survey-1', originalBlob);
    const loadedBlob = await storage.loadAsset('asset-survey-1');

    expect(loadedBlob).not.toBeNull();
    expect(loadedBlob?.type).toBe('image/png');
    const loadedBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(loadedBlob!);
    });
    const loadedBytes = new Uint8Array(loadedBuffer);
    expect(Array.from(loadedBytes)).toEqual(Array.from(binaryBytes));
  });

  it('automatically prunes orphaned binary assets on saveProject and clears cleanly', async () => {
    const storage = createProjectStorage(createAdapter('prune'));
    await storage.saveAsset('keep-survey', new Blob([new Uint8Array([1])], { type: 'image/png' }));
    await storage.saveAsset('keep-photo', new Blob([new Uint8Array([2])], { type: 'image/jpeg' }));
    await storage.saveAsset('orphan-asset', new Blob([new Uint8Array([3])], { type: 'image/png' }));

    const site: SiteBase = {
      ...INITIAL_SITE_BASE,
      propertySurvey: {
        assetId: 'keep-survey',
        fileName: 'survey.png',
        mimeType: 'image/png',
        sourceType: 'image',
        pageCount: 1,
        selectedPage: 1,
        widthPx: 100,
        heightPx: 100,
        opacity: 0.7,
        visible: true,
      },
      sitePhotos: [
        {
          id: 'p1',
          title: 'Yard',
          position: { x: 10, y: 10 },
          headingDeg: 0,
          fovDeg: 56,
          exifDetected: false,
          capturedNote: '',
          extractedInsights: [],
          assetId: 'keep-photo',
        },
      ],
    };

    await storage.saveProject({
      site,
      scenarios: INITIAL_SCENARIOS,
      activeScenarioId: INITIAL_SCENARIOS[0]!.id,
      settings: {
        units: 'imperial',
        activeTab: 'sun-beds',
        siteReviewComplete: true,
        snapToGrid: true,
        gridStepFt: 1,
      },
    });

    expect(await storage.loadAsset('keep-survey')).not.toBeNull();
    expect(await storage.loadAsset('keep-photo')).not.toBeNull();
    expect(await storage.loadAsset('orphan-asset')).toBeNull();

    await storage.clear();
    expect(await storage.loadAsset('keep-survey')).toBeNull();
    expect(await storage.loadProject()).toBeNull();
  });
});
