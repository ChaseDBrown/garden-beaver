import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import { useAssetUrls } from '../hooks/useAssetUrls';
import type { SiteBase } from '../types/domain';
import {
  createMemoryStorageAdapter,
  createProjectStorage,
} from './projectStorage';

describe('ProjectStorage (in-memory adapter)', () => {
  const originalCreateObjectUrl = URL.createObjectURL;
  const originalRevokeObjectUrl = URL.revokeObjectURL;
  let urlSeq = 0;

  beforeEach(() => {
    urlSeq = 0;
    URL.createObjectURL = vi.fn(() => `blob:test-url-${++urlSeq}`);
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectUrl;
    URL.revokeObjectURL = originalRevokeObjectUrl;
  });

  it('hydrates asset URLs via subscribeAssetUrls, updates on saveAsset, and revokes stale URLs', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());
    await storage.saveAsset(
      'survey-1',
      new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
    );
    await storage.saveAsset(
      'photo-1',
      new Blob([new Uint8Array([4, 5, 6])], { type: 'image/jpeg' }),
    );

    const siteWithBoth: SiteBase = {
      ...INITIAL_SITE_BASE,
      propertySurvey: {
        assetId: 'survey-1',
        fileName: 'plat.png',
        mimeType: 'image/png',
        sourceType: 'image',
        pageCount: 1,
        selectedPage: 1,
        widthPx: 800,
        heightPx: 600,
        opacity: 0.7,
        visible: true,
      },
      sitePhotos: [
        {
          id: 'p1',
          title: 'Front Yard',
          position: { x: 20, y: 20 },
          headingDeg: 0,
          fovDeg: 56,
          exifDetected: false,
          capturedNote: '',
          extractedInsights: [],
          assetId: 'photo-1',
        },
      ],
    };

    const snapshots: Array<Readonly<Record<string, string>>> = [];
    const unsubscribe = storage.subscribeAssetUrls(siteWithBoth, (urls) => {
      snapshots.push(urls);
    });

    await waitFor(() => {
      const latest = snapshots[snapshots.length - 1];
      expect(latest?.['survey-1']).toBeDefined();
      expect(latest?.['photo-1']).toBeDefined();
    });

    const initialPhotoUrl = snapshots[snapshots.length - 1]!['photo-1']!;

    // Updating an asset revokes the previous object URL and emits a new one
    const replacedUrl = await storage.saveAsset(
      'photo-1',
      new Blob([new Uint8Array([7, 8, 9])], { type: 'image/jpeg' }),
    );
    expect(replacedUrl).toBeDefined();
    expect(replacedUrl).not.toBe(initialPhotoUrl);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(initialPhotoUrl);
    expect(snapshots[snapshots.length - 1]?.['photo-1']).toBe(replacedUrl);

    // refreshAssetUrls revokes cached URLs and re-hydrates active subscribers
    storage.refreshAssetUrls();
    await waitFor(() => {
      const latest = snapshots[snapshots.length - 1];
      expect(latest?.['survey-1']).toBeDefined();
      expect(latest?.['photo-1']).toBeDefined();
      expect(latest?.['photo-1']).not.toBe(replacedUrl);
    });

    unsubscribe();
  });

  it('prunes unreferenced assets automatically on saveProject and round-trips exportArchive/importArchive', async () => {
    const source = createProjectStorage(createMemoryStorageAdapter());
    await source.saveAsset(
      'survey-keep',
      new Blob([new Uint8Array([10, 20])], { type: 'image/png' }),
    );
    await source.saveAsset(
      'orphan-drop',
      new Blob([new Uint8Array([30, 40])], { type: 'image/png' }),
    );

    const site: SiteBase = {
      ...INITIAL_SITE_BASE,
      propertyName: '205 Fern Hollow',
      propertySurvey: {
        assetId: 'survey-keep',
        fileName: 'fern.png',
        mimeType: 'image/png',
        sourceType: 'image',
        pageCount: 1,
        selectedPage: 1,
        widthPx: 1000,
        heightPx: 1000,
        opacity: 0.7,
        visible: true,
      },
      sitePhotos: [],
    };

    const projectData = {
      site,
      scenarios: INITIAL_SCENARIOS,
      activeScenarioId: INITIAL_SCENARIOS[0]!.id,
      customSpecies: [],
      settings: {
        units: 'imperial' as const,
        activeTab: 'sun-beds' as const,
        siteReviewComplete: true,
        snapToGrid: true,
        gridStepFt: 1,
      },
    };

    await source.saveProject(projectData);
    expect(await source.loadAsset('survey-keep')).not.toBeNull();
    expect(await source.loadAsset('orphan-drop')).toBeNull();

    const archiveBlob = await source.exportArchive(projectData);
    expect(archiveBlob.type).toBe('application/zip');

    const target = createProjectStorage(createMemoryStorageAdapter());
    await target.saveAsset(
      'stale-before-import',
      new Blob([new Uint8Array([99])], { type: 'image/png' }),
    );

    const imported = await target.importArchive(archiveBlob);
    expect(imported.record.site.propertyName).toBe('205 Fern Hollow');
    expect(imported.importedAssetIds).toEqual(['survey-keep']);
    expect(await target.loadAsset('survey-keep')).not.toBeNull();
    expect(await target.loadAsset('stale-before-import')).toBeNull();
  });

  it('drives the thin useAssetUrls React adapter without dbName threading', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());
    const site: SiteBase = {
      ...INITIAL_SITE_BASE,
      propertySurvey: {
        assetId: 'hook-survey',
        fileName: 'hook.png',
        mimeType: 'image/png',
        sourceType: 'image',
        pageCount: 1,
        selectedPage: 1,
        widthPx: 640,
        heightPx: 480,
        opacity: 0.65,
        visible: true,
      },
      sitePhotos: [],
    };

    const { result, unmount } = renderHook(() => useAssetUrls(site, storage));
    expect(result.current.urls).toEqual({});

    await act(async () => {
      await result.current.registerAssetBlob(
        'hook-survey',
        new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' }),
      );
    });

    await waitFor(() => {
      expect(result.current.urls['hook-survey']).toBeDefined();
    });

    unmount();
  });
});
