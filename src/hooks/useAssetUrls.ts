import { useCallback, useEffect, useState } from 'react';
import { projectStorage, type ProjectStorage } from '../services/projectStorage';
import type { SiteBase } from '../types/domain';

export interface AssetUrlRegistry {
  urls: Readonly<Record<string, string>>;
  registerAssetBlob: (assetId: string, blob: Blob) => Promise<string | undefined>;
  refreshAssets: () => void;
}

function shallowEqualUrls(
  a: Readonly<Record<string, string>>,
  b: Readonly<Record<string, string>>,
): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

export function useAssetUrls(
  site: SiteBase,
  storage: ProjectStorage = projectStorage,
): AssetUrlRegistry {
  const [urls, setUrls] = useState<Readonly<Record<string, string>>>({});

  useEffect(() => {
    return storage.subscribeAssetUrls(site, (nextUrls) => {
      setUrls((prev) => (shallowEqualUrls(prev, nextUrls) ? prev : nextUrls));
    });
  }, [storage, site]);

  const registerAssetBlob = useCallback(
    (assetId: string, blob: Blob) => storage.saveAsset(assetId, blob),
    [storage],
  );

  const refreshAssets = useCallback(() => {
    storage.refreshAssetUrls();
  }, [storage]);

  return { urls, registerAssetBlob, refreshAssets };
}
