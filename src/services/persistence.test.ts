import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import type { DesignScenario, SiteBase } from '../types/domain';
import {
  clearProjectDb,
  loadAssetBlob,
  loadProjectRecord,
  pruneUnusedAssets,
  saveAssetBlob,
  saveProjectRecord,
  type PersistedProjectRecord,
} from './persistence';

function makeTestDbName(suffix: string): string {
  return `garden-beaver-test-${suffix}-${Date.now()}`;
}

describe('IndexedDB Project & Binary Asset Persistence', () => {
  it('returns null when loading from an empty IndexedDB store', async () => {
    const dbName = makeTestDbName('empty');
    const loaded = await loadProjectRecord({ dbName });
    expect(loaded).toBeNull();
  });

  it('round-trips SiteBase, multiple DesignScenarios, activeScenarioId, and custom settings', async () => {
    const dbName = makeTestDbName('roundtrip');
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

    const record: Omit<PersistedProjectRecord, 'id' | 'schemaVersion' | 'updatedAt'> = {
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
    };

    await saveProjectRecord(record, { dbName });
    const reloaded = await loadProjectRecord({ dbName });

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

  it('stores and reloads binary survey and photo Blobs in the assets store without base64 bloat', async () => {
    const dbName = makeTestDbName('blobs');
    const binaryBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5]);
    const originalBlob = new Blob([binaryBytes], { type: 'image/png' });

    await saveAssetBlob('asset-survey-1', originalBlob, { dbName });
    const loadedBlob = await loadAssetBlob('asset-survey-1', { dbName });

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

  it('prunes orphaned binary assets and clears project DB cleanly', async () => {
    const dbName = makeTestDbName('prune');
    await saveAssetBlob('keep-survey', new Blob([new Uint8Array([1])], { type: 'image/png' }), {
      dbName,
    });
    await saveAssetBlob('keep-photo', new Blob([new Uint8Array([2])], { type: 'image/jpeg' }), {
      dbName,
    });
    await saveAssetBlob('orphan-asset', new Blob([new Uint8Array([3])], { type: 'image/png' }), {
      dbName,
    });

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

    await pruneUnusedAssets(site, { dbName });

    expect(await loadAssetBlob('keep-survey', { dbName })).not.toBeNull();
    expect(await loadAssetBlob('keep-photo', { dbName })).not.toBeNull();
    expect(await loadAssetBlob('orphan-asset', { dbName })).toBeNull();

    await clearProjectDb({ dbName });
    expect(await loadAssetBlob('keep-survey', { dbName })).toBeNull();
    expect(await loadProjectRecord({ dbName })).toBeNull();
  });
});
