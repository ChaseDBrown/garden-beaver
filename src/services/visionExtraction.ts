import type { SiteBase } from '../types/domain';
import {
  cropImageBlob,
  type CropImageResult,
  DEFAULT_VISION_MAX_JSON_BYTES,
  drawCoordinateGridOverlay,
  drawVerificationOverlayImage,
  fitImagesToPayloadBudget,
  HARD_VISION_MAX_JSON_BYTES,
  isUsableLotBoundingBox,
  snapAxisAlignedLotBoundary,
} from '../utils/imageProcessing';
import { extractClosedCadLoopsByLineWidth, matchPolygonToClosedCadLoop } from '../utils/cadRegions';
import { extractSurveyPdfSegments, type CadSegmentPx } from './surveyPdf';
import {
  buildOfflineFixtureExtraction,
  buildOfflineFixturePhotoAnalysis,
  type ProviderTargetConfig,
  type VisionImageInput,
  type VisionSitePhotoInput,
} from './visionProviders';
import {
  buildExistingSiteSummary,
  computeNorthAngleFromBearing,
  filterSitePhotoAnalysisToLockedSite,
  resolveExtractionCoordinates,
} from './visionGeometry';
import {
  extractJsonCandidate,
  LocateLotOutputSchema,
  type LocateLotOutput,
  type ParseSitePhotoAnalysisResult,
  type ParseVisionExtractionResult,
  parseSitePhotoAnalysisResponse,
  parseVisionExtractionResponse,
  roundTenths,
  type UnderlayUpdatePayload,
  type VisionExtractionOutput,
} from './visionSchemas';
import { toProviderTargetConfig, type VisionSettings } from './visionSettings';

export * from './visionSchemas';
export * from './visionSettings';
export * from './visionGeometry';

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(
    typeof blob.arrayBuffer === 'function'
      ? await blob.arrayBuffer()
      : await new Response(blob).arrayBuffer(),
  );
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function resolveProviderMeta(provider: ProviderTargetConfig): {
  providerLabel: string;
  activeModel: string;
} {
  if (provider.mode === 'offline-fixture') {
    return { providerLabel: 'offline-fixture', activeModel: 'deterministic-fixture-v1' };
  }
  if (provider.mode === 'local-openai') {
    return { providerLabel: 'local-openai', activeModel: provider.model };
  }
  return { providerLabel: provider.byokProvider, activeModel: provider.model };
}

export interface RunVisionExtractionInput {
  settings: VisionSettings;
  site: SiteBase;
  surveyBlob?: Blob | null;
  pdfBlob?: Blob | null;
  photoBlobs?: Record<string, Blob>;
  autoCropSurvey?: boolean;
  refineAlignment?: boolean;
  pdfRenderScale?: number;
  onProgress?: (message: string) => void;
  cropImpl?: typeof cropImageBlob;
  gridOverlayImpl?: typeof drawCoordinateGridOverlay;
  verifyOverlayImpl?: typeof drawVerificationOverlayImage;
  snapLotImpl?: typeof snapAxisAlignedLotBoundary;
  extractPdfSegmentsImpl?: typeof extractSurveyPdfSegments;
  fetchImpl?: typeof fetch;
  maxJsonBytes?: number;
  hardMaxJsonBytes?: number;
}

export async function runVisionExtraction({
  settings,
  site,
  surveyBlob,
  pdfBlob,
  autoCropSurvey = true,
  refineAlignment = true,
  pdfRenderScale,
  onProgress,
  cropImpl = cropImageBlob,
  gridOverlayImpl = drawCoordinateGridOverlay,
  verifyOverlayImpl = drawVerificationOverlayImage,
  snapLotImpl = snapAxisAlignedLotBoundary,
  extractPdfSegmentsImpl = extractSurveyPdfSegments,
  fetchImpl = globalThis.fetch,
  maxJsonBytes = DEFAULT_VISION_MAX_JSON_BYTES,
  hardMaxJsonBytes = HARD_VISION_MAX_JSON_BYTES,
}: RunVisionExtractionInput): Promise<ParseVisionExtractionResult> {
  if (settings.mode === 'offline-fixture') {
    const fixture = buildOfflineFixtureExtraction({
      propertyName: site.propertyName,
      address: site.address,
      lotWidthFt: site.lotWidthFt,
      lotHeightFt: site.lotHeightFt,
      surveyWidthPx: site.propertySurvey?.widthPx,
      surveyHeightPx: site.propertySurvey?.heightPx,
      sitePhotoIds: site.sitePhotos.map((p) => ({ id: p.id, title: p.title })),
    });
    const parsed = parseVisionExtractionResponse(fixture);
    if (parsed.status === 'ok' || parsed.status === 'partial') {
      return {
        ...parsed,
        provider: 'offline-fixture',
        model: 'deterministic-fixture-v1',
        scaleSource: '2-point calibration',
        extractionMethod: 'extract',
      };
    }
    return parsed;
  }

  if (!surveyBlob) {
    return {
      status: 'error',
      errorCode: 'MISSING_MEDIA',
      message:
        'Upload a Property Survey first, or switch Vision Provider Settings to Offline Fixture mode.',
      warnings: [],
    };
  }

  const provider = toProviderTargetConfig(settings);
  const { providerLabel, activeModel } = resolveProviderMeta(provider);
  const passWarnings: string[] = [];
  let locateData: LocateLotOutput | undefined;
  let croppedResult: CropImageResult | null = null;

  // Pass 1: Locate subject property lot, Compass North, scale text, and address on full sheet
  if (autoCropSurvey) {
    onProgress?.('Locating property lot on Property Survey…');
    try {
      const pass1Fitted = await fitImagesToPayloadBudget({
        surveyBlob,
        photoBlobs: [],
        maxJsonBytes,
        hardMaxJsonBytes,
      });
      if (!pass1Fitted.exceedsHardLimit && pass1Fitted.surveyBlob) {
        const pass1SurveyImage: VisionImageInput = {
          id: site.propertySurvey?.assetId ?? 'survey-upload',
          label: site.propertySurvey?.fileName ?? 'Property Survey',
          mimeType:
            pass1Fitted.surveyBlob.type || site.propertySurvey?.mimeType || 'image/png',
          base64Data: await blobToBase64(pass1Fitted.surveyBlob),
        };
        const pass1Res = await fetchImpl('/api/vision/extract', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            provider,
            task: 'locate-lot',
            surveyImage: pass1SurveyImage,
            siteContext: {
              propertyName: site.propertyName,
              address: site.address,
              surveyWidthPx: site.propertySurvey?.widthPx,
              surveyHeightPx: site.propertySurvey?.heightPx,
            },
          }),
        });
        const pass1Json = (await pass1Res.json().catch(() => null)) as {
          ok?: boolean;
          rawText?: string;
        } | null;

        if (pass1Res.ok && pass1Json?.ok && typeof pass1Json.rawText === 'string') {
          const parsedLocate = LocateLotOutputSchema.safeParse(
            extractJsonCandidate(pass1Json.rawText),
          );
          if (parsedLocate.success && isUsableLotBoundingBox(parsedLocate.data.lotBoundingBox)) {
            locateData = parsedLocate.data;
            croppedResult = await cropImpl(surveyBlob, parsedLocate.data.lotBoundingBox, 0.04);
          } else {
            passWarnings.push(
              'Auto-crop could not isolate the lot; extracted from the full Property Survey instead.',
            );
          }
        } else {
          passWarnings.push(
            'Auto-crop could not isolate the lot; extracted from the full Property Survey instead.',
          );
        }
      }
    } catch {
      passWarnings.push(
        'Auto-crop could not isolate the lot; extracted from the full Property Survey instead.',
      );
    }
  }

  onProgress?.('Extracting Site Base geometry & structures from Property Survey…');

  const workingSurveyBlob = croppedResult ? croppedResult.blob : surveyBlob;
  const workingSurveyWidthPx = croppedResult?.widthPx ?? site.propertySurvey?.widthPx;
  const workingSurveyHeightPx = croppedResult?.heightPx ?? site.propertySurvey?.heightPx;

  const griddedSurveyBlob = await gridOverlayImpl(workingSurveyBlob).catch(() => workingSurveyBlob);
  const hasGridOverlay = griddedSurveyBlob !== workingSurveyBlob;

  const fitted = await fitImagesToPayloadBudget({
    surveyBlob: griddedSurveyBlob,
    photoBlobs: [],
    maxJsonBytes,
    hardMaxJsonBytes,
  });

  if (fitted.exceedsHardLimit) {
    const mb = (fitted.finalJsonBytes / (1024 * 1024)).toFixed(1);
    return {
      status: 'error',
      errorCode: 'PAYLOAD_TOO_LARGE',
      message: `Property Survey still exceeds the 25 MB upload limit after automatic resizing (~${mb} MB).`,
      warnings: [],
    };
  }

  let surveyImage: VisionImageInput | undefined;
  if (fitted.surveyBlob) {
    surveyImage = {
      id: croppedResult
        ? `${site.propertySurvey?.assetId ?? 'survey'}-crop`
        : (site.propertySurvey?.assetId ?? 'survey-upload'),
      label: site.propertySurvey?.fileName ?? 'Property Survey',
      mimeType: fitted.surveyBlob.type || site.propertySurvey?.mimeType || 'image/png',
      base64Data: await blobToBase64(fitted.surveyBlob),
    };
  }

  const resizeNotice = fitted.wasResized
    ? `Automatically resized ${fitted.resizedCount} image${fitted.resizedCount === 1 ? '' : 's'} to fit the 25 MB upload limit (${(fitted.finalJsonBytes / (1024 * 1024)).toFixed(1)} MB sent; originals preserved).`
    : undefined;

  const isGemini = provider.mode === 'byok' && provider.byokProvider === 'gemini';

  try {
    const res = await fetchImpl('/api/vision/extract', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        provider,
        task: 'extract',
        ...(isGemini ? { mediaResolution: 'MEDIA_RESOLUTION_HIGH' } : {}),
        surveyImage,
        sitePhotos: [],
        siteContext: {
          propertyName: locateData?.propertyName ?? site.propertyName,
          address: locateData?.address ?? site.address,
          lotWidthFt: site.lotWidthFt,
          lotHeightFt: site.lotHeightFt,
          surveyWidthPx: workingSurveyWidthPx,
          surveyHeightPx: workingSurveyHeightPx,
          scaleText: locateData?.scaleText,
          northAngleDegHint: locateData?.northAngleDeg,
          isCroppedSurvey: Boolean(croppedResult),
          hasGridOverlay,
          sitePhotoIds: [],
        },
      }),
    });

    const json = (await res.json()) as {
      ok?: boolean;
      rawText?: string;
      error?: { message?: string };
    };

    if (!res.ok || !json.ok || typeof json.rawText !== 'string') {
      return {
        status: 'error',
        errorCode: 'PROXY_ERROR',
        message: json.error?.message ?? `Vision extraction failed (HTTP ${res.status}).`,
        warnings: [],
      };
    }

    const parsed = parseVisionExtractionResponse(json.rawText);
    if (parsed.status === 'error') {
      return parsed;
    }

    const hintNorth = locateData?.northAngleDeg ?? parsed.data.northAngleDeg;
    const bearingInfo = locateData?.lotEdgeBearing ?? parsed.data.lotEdgeBearing;
    const derivedBearingNorth = bearingInfo
      ? computeNorthAngleFromBearing(bearingInfo.edge, bearingInfo.bearing, hintNorth)
      : null;

    let mergedRawData: Partial<VisionExtractionOutput> = {
      ...parsed.data,
      propertyName: parsed.data.propertyName ?? locateData?.propertyName,
      address: parsed.data.address ?? locateData?.address,
      latitude: parsed.data.latitude ?? locateData?.latitude,
      longitude: parsed.data.longitude ?? locateData?.longitude,
      usdaZone: parsed.data.usdaZone ?? locateData?.usdaZone,
      usdaSubzone: parsed.data.usdaSubzone ?? locateData?.usdaSubzone,
      scaleText: locateData?.scaleText ?? parsed.data.scaleText,
      northAngleDeg: derivedBearingNorth ?? hintNorth,
      lotEdgeBearing: bearingInfo,
      strippedClutter: Array.from(
        new Set([...(locateData?.strippedClutter ?? []), ...(parsed.data.strippedClutter ?? [])]),
      ),
    };

    if (
      mergedRawData.coordinateSpace === 'normalized-1000' &&
      mergedRawData.lotBoundary &&
      mergedRawData.lotBoundary.length === 4
    ) {
      const snappedLot = await snapLotImpl(workingSurveyBlob, mergedRawData.lotBoundary).catch(
        () => null,
      );
      if (snappedLot && snappedLot.snappedCount > 0) {
        mergedRawData = {
          ...mergedRawData,
          lotBoundary: snappedLot.points,
        };
      }
    }

    let finalStatus: 'ok' | 'partial' = parsed.status;
    let parseWarnings = parsed.warnings;
    let extractionMethod: 'extract' | 'refine' = 'extract';

    // Pass 2b: Visual self-check refinement pass (local models only; skipped for BYOK)
    if (
      provider.mode === 'local-openai' &&
      refineAlignment &&
      mergedRawData.coordinateSpace === 'normalized-1000' &&
      (mergedRawData.obstacles?.length ?? 0) > 0
    ) {
      try {
        const verifyBlob = await verifyOverlayImpl(workingSurveyBlob, {
          lotBoundary: mergedRawData.lotBoundary,
          obstacles: mergedRawData.obstacles,
        }).catch(() => workingSurveyBlob);

        if (verifyBlob && verifyBlob !== workingSurveyBlob) {
          onProgress?.('Refining alignment against Property Survey…');
          const refineFitted = await fitImagesToPayloadBudget({
            surveyBlob: verifyBlob,
            photoBlobs: [],
            maxJsonBytes,
            hardMaxJsonBytes,
          });

          if (!refineFitted.exceedsHardLimit && refineFitted.surveyBlob) {
            const draftSummary = JSON.stringify({
              lotBoundary: mergedRawData.lotBoundary,
              obstacles: (mergedRawData.obstacles ?? []).map((obs, index) => ({
                index,
                id: obs.id,
                name: obs.name,
                kind: obs.kind,
                heightFt: obs.heightFt,
                ...(obs.setbacks ? { setbacks: obs.setbacks } : {}),
                points: obs.points,
              })),
            });

            const refineImage: VisionImageInput = {
              id: `${site.propertySurvey?.assetId ?? 'survey'}-verify`,
              label: site.propertySurvey?.fileName ?? 'Property Survey',
              mimeType: refineFitted.surveyBlob.type || 'image/png',
              base64Data: await blobToBase64(refineFitted.surveyBlob),
            };

            const refineRes = await fetchImpl('/api/vision/extract', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                provider,
                task: 'refine',
                ...(isGemini ? { mediaResolution: 'MEDIA_RESOLUTION_HIGH' } : {}),
                surveyImage: refineImage,
                sitePhotos: [],
                siteContext: {
                  propertyName: mergedRawData.propertyName ?? site.propertyName,
                  address: mergedRawData.address ?? site.address,
                  surveyWidthPx: workingSurveyWidthPx,
                  surveyHeightPx: workingSurveyHeightPx,
                  scaleText: mergedRawData.scaleText,
                  northAngleDegHint: mergedRawData.northAngleDeg,
                  isCroppedSurvey: Boolean(croppedResult),
                  hasGridOverlay: true,
                  draftExtractionJson: draftSummary,
                },
              }),
            });

            const refineJson = (await refineRes.json().catch(() => null)) as {
              ok?: boolean;
              rawText?: string;
            } | null;

            if (refineRes.ok && refineJson?.ok && typeof refineJson.rawText === 'string') {
              const refineParsed = parseVisionExtractionResponse(refineJson.rawText);
              if (
                refineParsed.status === 'ok' ||
                (refineParsed.status === 'partial' &&
                  Array.isArray(refineParsed.data.obstacles) &&
                  refineParsed.data.obstacles.length > 0)
              ) {
                mergedRawData = {
                  ...mergedRawData,
                  obstacles: refineParsed.data.obstacles,
                  ...(refineParsed.data.existingFeatures !== undefined
                    ? { existingFeatures: refineParsed.data.existingFeatures }
                    : {}),
                  ...(refineParsed.data.slopeZones !== undefined
                    ? { slopeZones: refineParsed.data.slopeZones }
                    : {}),
                  ...(refineParsed.data.strippedClutter !== undefined
                    ? {
                        strippedClutter: Array.from(
                          new Set([
                            ...(mergedRawData.strippedClutter ?? []),
                            ...refineParsed.data.strippedClutter,
                          ]),
                        ),
                      }
                    : {}),
                };
                extractionMethod = 'refine';
                if (refineParsed.status === 'ok') {
                  finalStatus = 'ok';
                  parseWarnings = [];
                } else {
                  parseWarnings = refineParsed.warnings;
                }
              } else {
                passWarnings.push(
                  'Alignment refinement pass could not be applied; kept initial extraction.',
                );
              }
            } else {
              passWarnings.push(
                'Alignment refinement pass could not be applied; kept initial extraction.',
              );
            }
          }
        }
      } catch {
        passWarnings.push(
          'Alignment refinement pass could not be applied; kept initial extraction.',
        );
      }
    }

    const effectivePdfScale = pdfRenderScale ?? site.propertySurvey?.pdfRenderScale;
    let cadSegmentsPx: CadSegmentPx[] | undefined;
    if (
      pdfBlob &&
      effectivePdfScale &&
      effectivePdfScale > 0 &&
      site.propertySurvey?.sourceType === 'pdf'
    ) {
      const rawSegs = await extractPdfSegmentsImpl(
        pdfBlob,
        site.propertySurvey.selectedPage ?? 1,
        effectivePdfScale,
        {
          cropBoxPx: croppedResult?.cropBoxPx,
          includeThinFills: true,
          minKeepLenPx: 0.5 * effectivePdfScale,
        },
      ).catch(() => []);
      if (rawSegs.length > 0) {
        if (croppedResult) {
          const { x: cx, y: cy, width: cw, height: ch } = croppedResult.cropBoxPx;
          const pad = 20;
          cadSegmentsPx = rawSegs
            .map((s) => ({
              ...s,
              x1: s.x1 - cx,
              y1: s.y1 - cy,
              x2: s.x2 - cx,
              y2: s.y2 - cy,
            }))
            .filter(
              (s) =>
                Math.max(s.x1, s.x2) >= -pad &&
                Math.min(s.x1, s.x2) <= cw + pad &&
                Math.max(s.y1, s.y2) >= -pad &&
                Math.min(s.y1, s.y2) <= ch + pad,
            );
        } else {
          cadSegmentsPx = rawSegs;
        }
      }
    }

    const skipCadSnapObstacleIndices = new Set<number>();
    let houseLoopSnapped = false;
    if (
      cadSegmentsPx &&
      cadSegmentsPx.length > 0 &&
      effectivePdfScale &&
      effectivePdfScale > 0 &&
      mergedRawData.coordinateSpace === 'normalized-1000' &&
      workingSurveyWidthPx &&
      workingSurveyWidthPx > 0 &&
      workingSurveyHeightPx &&
      workingSurveyHeightPx > 0 &&
      mergedRawData.obstacles &&
      mergedRawData.obstacles.length > 0
    ) {
      const closedLoops = extractClosedCadLoopsByLineWidth(cadSegmentsPx);
      if (closedLoops.length > 0) {
        const nextObstacles = mergedRawData.obstacles.map((obs, obsIdx) => {
          if (obs.kind !== 'house' || obs.points.length < 3) {
            return obs;
          }
          const ptsPx = obs.points.map((pt) => ({
            x: (pt.x / 1000) * workingSurveyWidthPx,
            y: (pt.y / 1000) * workingSurveyHeightPx,
          }));
          const matchedLoop = matchPolygonToClosedCadLoop(ptsPx, closedLoops, effectivePdfScale);
          if (!matchedLoop || matchedLoop.pointsPx.length < 3) {
            return obs;
          }
          skipCadSnapObstacleIndices.add(obsIdx);
          houseLoopSnapped = true;
          const nextObs = {
            ...obs,
            points: matchedLoop.pointsPx.map((pt) => ({
              x: roundTenths((pt.x / workingSurveyWidthPx) * 1000),
              y: roundTenths((pt.y / workingSurveyHeightPx) * 1000),
            })),
          };
          delete nextObs.setbacks;
          return nextObs;
        });
        if (houseLoopSnapped) {
          mergedRawData = { ...mergedRawData, obstacles: nextObstacles };
        }
      }
    }

    const minEdgeSnapSegLenPx = 3 * Math.max(0.5, effectivePdfScale ?? 1);
    const edgeSnapSegmentsPx = cadSegmentsPx
      ? cadSegmentsPx.filter((s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) >= minEdgeSnapSegLenPx)
      : undefined;
    const cadSnapped = houseLoopSnapped || Boolean(edgeSnapSegmentsPx && edgeSnapSegmentsPx.length > 0);

    const surveyDims =
      workingSurveyWidthPx &&
      workingSurveyHeightPx &&
      workingSurveyWidthPx > 0 &&
      workingSurveyHeightPx > 0
        ? { widthPx: workingSurveyWidthPx, heightPx: workingSurveyHeightPx }
        : undefined;
    const resolved = resolveExtractionCoordinates(mergedRawData, surveyDims, {
      reorigin: true,
      pdfRenderScale: effectivePdfScale,
      scaleText: locateData?.scaleText ?? mergedRawData.scaleText,
      suppressWholeLotSlope: true,
      ...(edgeSnapSegmentsPx && edgeSnapSegmentsPx.length > 0
        ? { cadSegmentsPx: edgeSnapSegmentsPx }
        : {}),
      ...(skipCadSnapObstacleIndices.size > 0 ? { skipCadSnapObstacleIndices } : {}),
    });

    const underlayUpdate: UnderlayUpdatePayload | undefined = surveyImage
      ? {
          ...(croppedResult
            ? {
                croppedBlob: croppedResult.blob,
                croppedWidthPx: croppedResult.widthPx,
                croppedHeightPx: croppedResult.heightPx,
              }
            : { clearCrop: true }),
          ...(resolved.underlayPlacement
            ? {
                underlayOffsetXFt: resolved.underlayPlacement.offsetXFt,
                underlayOffsetYFt: resolved.underlayPlacement.offsetYFt,
                underlayWidthFt: resolved.underlayPlacement.widthFt,
                underlayHeightFt: resolved.underlayPlacement.heightFt,
              }
            : {}),
        }
      : undefined;

    const allWarnings = [...passWarnings, ...parseWarnings, ...resolved.warnings];

    if (finalStatus === 'ok') {
      return {
        status: 'ok',
        data: resolved.data as VisionExtractionOutput,
        warnings: allWarnings,
        ...(resizeNotice ? { resizeNotice } : {}),
        ...(underlayUpdate ? { underlayUpdate } : {}),
        ...(resolved.scaleSource ? { scaleSource: resolved.scaleSource } : {}),
        ...(resolved.scaleText ? { scaleText: resolved.scaleText } : {}),
        provider: providerLabel,
        model: activeModel,
        extractionMethod,
        ...(cadSnapped ? { cadSnapped: true } : {}),
      };
    }

    return {
      status: 'partial',
      data: resolved.data,
      warnings: allWarnings,
      ...(resizeNotice ? { resizeNotice } : {}),
      ...(underlayUpdate ? { underlayUpdate } : {}),
      ...(resolved.scaleSource ? { scaleSource: resolved.scaleSource } : {}),
      ...(resolved.scaleText ? { scaleText: resolved.scaleText } : {}),
      provider: providerLabel,
      model: activeModel,
      extractionMethod,
      ...(cadSnapped ? { cadSnapped: true } : {}),
    };
  } catch (err) {
    return {
      status: 'error',
      errorCode: 'NETWORK_ERROR',
      message:
        err instanceof Error
          ? `Vision extraction request failed: ${err.message}`
          : 'Vision extraction request failed.',
      warnings: [],
    };
  }
}

export interface RunSitePhotoAnalysisInput {
  settings: VisionSettings;
  site: SiteBase;
  photoBlobs?: Record<string, Blob>;
  onProgress?: (message: string) => void;
  fetchImpl?: typeof fetch;
  maxJsonBytes?: number;
  hardMaxJsonBytes?: number;
}

export async function runSitePhotoAnalysis({
  settings,
  site,
  photoBlobs = {},
  onProgress,
  fetchImpl = globalThis.fetch,
  maxJsonBytes = DEFAULT_VISION_MAX_JSON_BYTES,
  hardMaxJsonBytes = HARD_VISION_MAX_JSON_BYTES,
}: RunSitePhotoAnalysisInput): Promise<ParseSitePhotoAnalysisResult> {
  if (settings.mode === 'offline-fixture') {
    const fixture = buildOfflineFixturePhotoAnalysis({
      propertyName: site.propertyName,
      address: site.address,
      lotWidthFt: site.lotWidthFt,
      lotHeightFt: site.lotHeightFt,
      existingSiteSummary: buildExistingSiteSummary(site),
      sitePhotoIds: site.sitePhotos.map((p) => ({ id: p.id, title: p.title })),
    });
    const filtered = filterSitePhotoAnalysisToLockedSite(fixture, site);
    return {
      status: 'ok',
      data: filtered.data,
      warnings: filtered.warnings,
      provider: 'offline-fixture',
      model: 'deterministic-fixture-v1',
    };
  }

  const activePhotos = site.sitePhotos.flatMap((photo) => {
    const blob = photo.assetId ? photoBlobs[photo.assetId] : undefined;
    return blob ? [{ photo, blob }] : [];
  });

  if (activePhotos.length === 0) {
    return {
      status: 'error',
      errorCode: 'MISSING_MEDIA',
      message:
        'Upload at least one Site Photo first, or switch Vision Provider Settings to Offline Fixture mode.',
      warnings: [],
    };
  }

  onProgress?.(
    `Analyzing ${activePhotos.length} placed Site Photo${activePhotos.length === 1 ? '' : 's'}…`,
  );

  const fitted = await fitImagesToPayloadBudget({
    surveyBlob: null,
    photoBlobs: activePhotos.map(({ photo, blob }) => ({ id: photo.id, blob })),
    maxJsonBytes,
    hardMaxJsonBytes,
  });

  if (fitted.exceedsHardLimit) {
    const mb = (fitted.finalJsonBytes / (1024 * 1024)).toFixed(1);
    return {
      status: 'error',
      errorCode: 'PAYLOAD_TOO_LARGE',
      message: `Site Photos still exceed the 25 MB upload limit after automatic resizing (~${mb} MB). Remove a few Site Photos and try again.`,
      warnings: [],
    };
  }

  const fittedPhotoMap = new Map(fitted.photoBlobs.map((entry) => [entry.id, entry.blob]));
  const sitePhotos: VisionSitePhotoInput[] = [];
  for (const { photo } of activePhotos) {
    const blob = fittedPhotoMap.get(photo.id);
    if (!blob) continue;
    sitePhotos.push({
      id: photo.id,
      label: photo.title,
      title: photo.title,
      headingDeg: photo.headingDeg,
      fovDeg: photo.fovDeg,
      positionFt: { x: photo.position.x, y: photo.position.y },
      exifClamped: photo.exifClamped,
      capturedNote: photo.capturedNote,
      mimeType: blob.type || photo.mimeType || 'image/jpeg',
      base64Data: await blobToBase64(blob),
    });
  }

  const resizeNotice = fitted.wasResized
    ? `Automatically resized ${fitted.resizedCount} Site Photo${fitted.resizedCount === 1 ? '' : 's'} to fit the 25 MB upload limit (${(fitted.finalJsonBytes / (1024 * 1024)).toFixed(1)} MB sent; originals preserved).`
    : undefined;

  const provider = toProviderTargetConfig(settings);
  const { providerLabel, activeModel } = resolveProviderMeta(provider);
  const isGemini = provider.mode === 'byok' && provider.byokProvider === 'gemini';

  try {
    const res = await fetchImpl('/api/vision/extract', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        provider,
        task: 'analyze-photos',
        ...(isGemini ? { mediaResolution: 'MEDIA_RESOLUTION_HIGH' } : {}),
        sitePhotos,
        siteContext: {
          propertyName: site.propertyName,
          address: site.address,
          lotWidthFt: site.lotWidthFt,
          lotHeightFt: site.lotHeightFt,
          northAngleDegHint: site.northAngleDeg,
          existingSiteSummary: buildExistingSiteSummary(site),
          sitePhotoIds: site.sitePhotos.map((p) => ({ id: p.id, title: p.title })),
        },
      }),
    });

    const json = (await res.json()) as {
      ok?: boolean;
      rawText?: string;
      error?: { message?: string };
    };

    if (!res.ok || !json.ok || typeof json.rawText !== 'string') {
      return {
        status: 'error',
        errorCode: 'PROXY_ERROR',
        message: json.error?.message ?? `Site Photo analysis failed (HTTP ${res.status}).`,
        warnings: [],
      };
    }

    const parsed = parseSitePhotoAnalysisResponse(json.rawText);
    if (parsed.status === 'error') {
      return parsed;
    }

    const filtered = filterSitePhotoAnalysisToLockedSite(parsed.data, site);
    return {
      status: 'ok',
      data: filtered.data,
      warnings: [...parsed.warnings, ...filtered.warnings],
      ...(resizeNotice ? { resizeNotice } : {}),
      provider: providerLabel,
      model: activeModel,
    };
  } catch (err) {
    return {
      status: 'error',
      errorCode: 'NETWORK_ERROR',
      message:
        err instanceof Error
          ? `Site Photo analysis request failed: ${err.message}`
          : 'Site Photo analysis request failed.',
      warnings: [],
    };
  }
}
