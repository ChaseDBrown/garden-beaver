import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_DB_NAME, loadAssetBlob, saveAssetBlob } from '../services/persistence';
import type { SiteBase } from '../types/domain';

export interface AssetUrlRegistry {
  urls: Readonly<Record<string, string>>;
  registerAssetBlob: (assetId: string, blob: Blob) => Promise<string | undefined>;
  refreshAssets: () => void;
}

function createObjectUrlSafe(blob: Blob): string | undefined {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return undefined;
  }
  return URL.createObjectURL(blob);
}

function revokeObjectUrlSafe(url: string): void {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

export function useAssetUrls(
  site: SiteBase,
  dbName: string = DEFAULT_DB_NAME,
): AssetUrlRegistry {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [reloadTick, setReloadTick] = useState(0);
  const urlCacheRef = useRef<Map<string, string>>(new Map());
  const pendingRef = useRef<Set<string>>(new Set());

  const refreshAssets = useCallback(() => {
    for (const url of urlCacheRef.current.values()) {
      revokeObjectUrlSafe(url);
    }
    urlCacheRef.current.clear();
    pendingRef.current.clear();
    setUrls({});
    setReloadTick((t) => t + 1);
  }, []);

  const registerAssetBlob = useCallback(
    async (assetId: string, blob: Blob): Promise<string | undefined> => {
      await saveAssetBlob(assetId, blob, { dbName });
      const existing = urlCacheRef.current.get(assetId);
      if (existing) {
        revokeObjectUrlSafe(existing);
      }
      const nextUrl = createObjectUrlSafe(blob);
      if (nextUrl) {
        urlCacheRef.current.set(assetId, nextUrl);
        setUrls((prev) => ({ ...prev, [assetId]: nextUrl }));
      }
      return nextUrl;
    },
    [dbName],
  );

  // Hydrate missing asset URLs from IndexedDB when SiteBase references them
  useEffect(() => {
    const neededIds: string[] = [];
    if (site.propertySurvey?.assetId) {
      neededIds.push(site.propertySurvey.assetId);
    }
    if (site.propertySurvey?.croppedAssetId) {
      neededIds.push(site.propertySurvey.croppedAssetId);
    }
    for (const photo of site.sitePhotos) {
      if (photo.assetId) {
        neededIds.push(photo.assetId);
      }
    }

    const neededSet = new Set(neededIds);

    // Revoke URLs for assets no longer referenced by SiteBase
    let pruned = false;
    for (const [assetId, url] of urlCacheRef.current.entries()) {
      if (!neededSet.has(assetId)) {
        revokeObjectUrlSafe(url);
        urlCacheRef.current.delete(assetId);
        pruned = true;
      }
    }
    if (pruned) {
      const nextUrls: Record<string, string> = {};
      for (const [k, v] of urlCacheRef.current.entries()) {
        nextUrls[k] = v;
      }
      setUrls(nextUrls);
    }

    // Load any referenced assets not yet in cache
    let cancelled = false;
    for (const assetId of neededSet) {
      if (urlCacheRef.current.has(assetId) || pendingRef.current.has(assetId)) {
        continue;
      }
      pendingRef.current.add(assetId);
      void loadAssetBlob(assetId, { dbName })
        .then((blob) => {
          pendingRef.current.delete(assetId);
          if (cancelled || !blob) return;
          const objectUrl = createObjectUrlSafe(blob);
          if (!objectUrl) return;
          urlCacheRef.current.set(assetId, objectUrl);
          setUrls((prev) => ({ ...prev, [assetId]: objectUrl }));
        })
        .catch(() => {
          pendingRef.current.delete(assetId);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [
    site.propertySurvey?.assetId,
    site.propertySurvey?.croppedAssetId,
    site.sitePhotos,
    dbName,
    reloadTick,
  ]);

  // Revoke all object URLs on unmount
  useEffect(() => {
    const cache = urlCacheRef.current;
    return () => {
      for (const url of cache.values()) {
        revokeObjectUrlSafe(url);
      }
      cache.clear();
    };
  }, []);

  return { urls, registerAssetBlob, refreshAssets };
}
