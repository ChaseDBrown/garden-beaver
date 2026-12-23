import React, { useId, useState } from 'react';
import {
  Camera,
  Check,
  Compass,
  Eye,
  EyeOff,
  FileUp,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Ruler,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeCalibrationMetrics,
  deriveUsdaZoneFromLatitude,
} from '../../engine/calibration';
import { projectStorage } from '../../services/projectStorage';
import {
  formatVisionProviderSummary,
  getDefaultVisionSettings,
  type VisionSettings,
} from '../../services/appPrefs';
import type { ProjectDispatch } from '../../state/projectModel';
import {
  analyzePlacedPhotos,
  extractSiteFromSurvey,
  ingestSitePhotos,
  ingestSurveyFile,
  selectSurveyPdfPage,
  type IngestionSummary,
  type SiteAssetStore,
  type VisionTransport,
} from '../../services/siteIngestion';
import type {
  SiteBase,
  UnitSystem,
} from '../../types/domain';
import { formatLength } from '../../utils/units';

export type SurveyComparisonMode = 'overlay' | 'original-survey' | 'extracted-base';

export interface SiteReviewDrawerProps {
  site: SiteBase;
  dispatch: ProjectDispatch;
  units?: UnitSystem;
  showCalibrationRuler?: boolean;
  hasChipBar?: boolean;
  selectedPhotoId: string | null;
  visionSettings?: VisionSettings;
  surveyComparisonMode?: SurveyComparisonMode;
  assetStore?: SiteAssetStore;
  visionTransport?: VisionTransport;
  onSelectPhoto: (photoId: string | null) => void;
  onClearSiteBase?: () => void;
  onToggleCalibrationRuler?: (visible: boolean) => void;
  onOpenVisionSettings?: () => void;
  onExtractionApplied?: () => void;
  onChangeComparisonMode?: (mode: SurveyComparisonMode) => void;
  onDone: () => void;
}

export const SiteReviewDrawer: React.FC<SiteReviewDrawerProps> = ({
  site,
  dispatch,
  units = 'imperial',
  showCalibrationRuler = true,
  hasChipBar = false,
  selectedPhotoId,
  visionSettings,
  surveyComparisonMode = 'overlay',
  assetStore = projectStorage,
  visionTransport,
  onSelectPhoto,
  onClearSiteBase,
  onToggleCalibrationRuler,
  onOpenVisionSettings,
  onExtractionApplied,
  onChangeComparisonMode,
  onDone,
}) => {
  const surveyInputId = useId();
  const photoInputId = useId();
  const autoCropId = useId();
  const refineAlignmentId = useId();
  const pageSelectId = useId();
  const opacitySliderId = useId();
  const underlayToggleId = useId();
  const rulerToggleId = useId();
  const knownDistanceId = useId();
  const northAngleId = useId();
  const propertyNameId = useId();
  const addressId = useId();
  const latId = useId();
  const lonId = useId();
  const zoneId = useId();
  const subzoneId = useId();

  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [extractionSummary, setExtractionSummary] = useState<IngestionSummary | null>(null);
  const [photoAnalysisSummary, setPhotoAnalysisSummary] = useState<{
    kind: 'ok';
    headline: string;
    details?: string;
  } | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isAnalyzingPhotos, setIsAnalyzingPhotos] = useState(false);
  const [autoCropSurvey, setAutoCropSurvey] = useState(true);
  const [refineAlignment, setRefineAlignment] = useState(true);
  const [isSelectingPhotos, setIsSelectingPhotos] = useState(false);
  const [checkedPhotoIds, setCheckedPhotoIds] = useState<Set<string>>(() => new Set());
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [confirmClearSiteBase, setConfirmClearSiteBase] = useState(false);

  const activeVisionSettings = visionSettings ?? getDefaultVisionSettings();

  const survey = site.propertySurvey;
  const { measuredSpanFt, scaleFactor } = computeCalibrationMetrics(site.calibration);
  const drawerClass = hasChipBar
    ? 'floating-card left-popup site-review-drawer has-chip-bar'
    : 'floating-card left-popup site-review-drawer';

  const handleSurveyFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    setBusyMessage(`Processing ${file.name}…`);
    try {
      const { survey: nextSurvey } = await ingestSurveyFile(file, {
        assetStore,
        existingOpacity: survey?.opacity,
      });
      dispatch({ type: 'SET_PROPERTY_SURVEY', survey: nextSurvey });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to load Property Survey file.',
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handlePdfPageChange = async (nextPage: number) => {
    if (!survey || !survey.pdfAssetId) return;
    setErrorMessage(null);
    setBusyMessage(`Rendering page ${nextPage}…`);

    try {
      const { surveyPatch } = await selectSurveyPdfPage(survey, nextPage, { assetStore });
      dispatch({ type: 'UPDATE_PROPERTY_SURVEY', patch: surveyPatch });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to render selected PDF page.',
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSitePhotosChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    setErrorMessage(null);
    setBusyMessage(`Importing ${files.length} Site Photo${files.length > 1 ? 's' : ''}…`);

    try {
      const { photos: imported } = await ingestSitePhotos(files, site, { assetStore });
      dispatch({ type: 'ADD_SITE_PHOTOS', photos: imported });
      if (imported[0]) {
        onSelectPhoto(imported[0].id);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to import Site Photo.',
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handleRunVisionExtraction = async () => {
    setErrorMessage(null);
    setExtractionSummary(null);
    setIsExtracting(true);
    setBusyMessage(
      `Extracting Site Base via ${formatVisionProviderSummary(activeVisionSettings)}…`,
    );

    try {
      const isLocalVlm = activeVisionSettings.mode === 'local-openai';
      const outcome = await extractSiteFromSurvey({
        settings: activeVisionSettings,
        site,
        assetStore,
        transport: visionTransport,
        autoCropSurvey,
        refineAlignment: isLocalVlm ? refineAlignment : false,
        onProgress: setBusyMessage,
      });

      if (outcome.status === 'error') {
        setErrorMessage(outcome.message);
        return;
      }

      dispatch({
        type: 'APPLY_VISION_EXTRACTION',
        extraction: outcome.patch.extraction,
        surveyPatch: outcome.patch.surveyPatch,
      });
      onExtractionApplied?.();
      setExtractionSummary(outcome.patch.summary);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Vision extraction failed unexpectedly.',
      );
    } finally {
      setIsExtracting(false);
      setBusyMessage(null);
    }
  };

  const handleAnalyzeSitePhotos = async () => {
    setErrorMessage(null);
    setPhotoAnalysisSummary(null);
    setIsAnalyzingPhotos(true);
    setBusyMessage(
      `Analyzing ${site.sitePhotos.length} Site Photo${site.sitePhotos.length === 1 ? '' : 's'} via ${formatVisionProviderSummary(activeVisionSettings)}…`,
    );

    try {
      const outcome = await analyzePlacedPhotos({
        settings: activeVisionSettings,
        site,
        assetStore,
        transport: visionTransport,
        onProgress: setBusyMessage,
      });

      if (outcome.status === 'error') {
        setErrorMessage(outcome.message);
        return;
      }

      dispatch({ type: 'APPLY_SITE_PHOTO_ANALYSIS', analysis: outcome.patch.analysis });
      setPhotoAnalysisSummary(outcome.patch.summary);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Site Photo analysis failed unexpectedly.',
      );
    } finally {
      setIsAnalyzingPhotos(false);
      setBusyMessage(null);
    }
  };

  return (
    <section
      className={drawerClass}
      data-hud="site-review-drawer"
      aria-label="Site Review setup and media"
    >
      <header className="card-header">
        <div>
          <h2 className="card-title">Site Review</h2>
          <p className="card-subtitle">Calibrate survey underlay &amp; Site Photos</p>
        </div>
        <button
          type="button"
          className="hud-btn primary"
          onClick={onDone}
          title="Complete Site Review and return to Sun & Beds"
        >
          <Check size={13} aria-hidden="true" />
          <span>Done</span>
        </button>
      </header>

      {busyMessage && (
        <div className="drawer-banner info" role="status">
          {busyMessage}
        </div>
      )}
      {errorMessage && (
        <div className="drawer-banner warn" role="alert">
          <span>{errorMessage}</span>
          <button
            type="button"
            className="chip-icon-btn"
            aria-label="Dismiss error"
            onClick={() => setErrorMessage(null)}
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Property Survey Upload & Underlay Controls */}
      <div className="drawer-section">
        <div className="section-head">
          <span className="section-label">Property Survey</span>
          {survey && (
            <button
              type="button"
              className="text-btn danger"
              onClick={() => dispatch({ type: 'SET_PROPERTY_SURVEY', survey: undefined })}
              aria-label="Remove Property Survey"
            >
              <Trash2 size={12} aria-hidden="true" />
              <span>Remove</span>
            </button>
          )}
        </div>

        <label className="upload-drop-btn" htmlFor={surveyInputId}>
          <FileUp size={15} aria-hidden="true" />
          <span>{survey ? 'Replace Property Survey' : 'Upload Property Survey'}</span>
          <span className="upload-hint">PNG, JPG, WebP, or PDF</span>
        </label>
        <input
          id={surveyInputId}
          type="file"
          className="visually-hidden"
          aria-label="Upload Property Survey"
          accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf"
          onChange={(e) => {
            void handleSurveyFileChange(e);
          }}
        />

        {survey && (
          <div className="survey-meta-box">
            <div className="survey-file-row">
              <ImageIcon size={14} aria-hidden="true" />
              <span className="survey-file-name" title={survey.fileName}>
                {survey.fileName}
              </span>
              <span className="mono-val survey-dims">
                {survey.widthPx}×{survey.heightPx}
              </span>
            </div>

            {survey.sourceType === 'pdf' && survey.pageCount > 1 && (
              <div className="control-row">
                <label htmlFor={pageSelectId} className="control-label">
                  PDF Page
                </label>
                <select
                  id={pageSelectId}
                  aria-label="Property Survey PDF page"
                  className="hud-select"
                  value={survey.selectedPage}
                  onChange={(e) => {
                    void handlePdfPageChange(Number(e.target.value));
                  }}
                >
                  {Array.from({ length: survey.pageCount }, (_, idx) => idx + 1).map((pg) => (
                    <option key={pg} value={pg}>
                      Page {pg} of {survey.pageCount}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="control-row">
              <label htmlFor={underlayToggleId} className="checkbox-label">
                <input
                  id={underlayToggleId}
                  type="checkbox"
                  checked={survey.visible}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_PROPERTY_SURVEY',
                      patch: { visible: e.target.checked },
                    })
                  }
                />
                {survey.visible ? (
                  <Eye size={13} aria-hidden="true" />
                ) : (
                  <EyeOff size={13} aria-hidden="true" />
                )}
                <span>Show Property Survey underlay</span>
              </label>
            </div>

            <div className="control-row">
              <label htmlFor={opacitySliderId} className="control-label">
                Opacity
              </label>
              <input
                id={opacitySliderId}
                type="range"
                aria-label="Survey underlay opacity"
                min={0.1}
                max={1}
                step={0.05}
                value={survey.opacity}
                onChange={(e) =>
                  dispatch({
                    type: 'UPDATE_PROPERTY_SURVEY',
                    patch: { opacity: Number(e.target.value) },
                  })
                }
              />
              <span className="mono-val control-val">
                {Math.round(survey.opacity * 100)}%
              </span>
            </div>

            {survey.lastExtraction && (
              <p className="drawer-hint">
                {survey.lastExtraction.scaleSource
                  ? `Scale: ${survey.lastExtraction.scaleSource}`
                  : 'Extracted'}
                {survey.lastExtraction.model ? ` · Model: ${survey.lastExtraction.model}` : ''}
                {survey.lastExtraction.method
                  ? ` · ${survey.lastExtraction.method === 'refine' ? '3-pass' : '2-pass'}${survey.lastExtraction.cadSnapped ? ' + CAD' : ''}`
                  : ''}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Vision Extraction & Survey Comparison */}
      <div className="drawer-section">
        <div className="section-head">
          <span className="section-label">Vision Extraction</span>
          <button
            type="button"
            className="hud-btn"
            aria-label="Configure Vision Provider"
            onClick={onOpenVisionSettings}
          >
            <Settings2 size={12} aria-hidden="true" />
            <span>{formatVisionProviderSummary(activeVisionSettings)}</span>
          </button>
        </div>

        <button
          type="button"
          className="hud-btn primary"
          disabled={isExtracting || isAnalyzingPhotos}
          onClick={() => {
            void handleRunVisionExtraction();
          }}
        >
          {isExtracting ? (
            <Loader2 size={13} className="spin" aria-hidden="true" />
          ) : (
            <Sparkles size={13} aria-hidden="true" />
          )}
          <span>{isExtracting ? 'Extracting Survey Geometry…' : 'Extract Survey Geometry'}</span>
        </button>

        {survey && (
          <>
            <label htmlFor={autoCropId} className="checkbox-label">
              <input
                id={autoCropId}
                type="checkbox"
                checked={autoCropSurvey}
                onChange={(e) => setAutoCropSurvey(e.target.checked)}
              />
              <span>Auto-crop to property lot</span>
            </label>
            {activeVisionSettings.mode === 'local-openai' && (
              <label htmlFor={refineAlignmentId} className="checkbox-label">
                <input
                  id={refineAlignmentId}
                  type="checkbox"
                  checked={refineAlignment}
                  onChange={(e) => setRefineAlignment(e.target.checked)}
                />
                <span>Refine alignment (extra pass)</span>
              </label>
            )}
          </>
        )}

        {extractionSummary && (
          <div
            className={
              extractionSummary.kind === 'partial' ? 'drawer-banner warn' : 'drawer-banner ok'
            }
            role="status"
          >
            <div className="extraction-summary-body">
              <strong>{extractionSummary.headline}</strong>
              {extractionSummary.details && <span>{extractionSummary.details}</span>}
            </div>
          </div>
        )}

        <div className="control-row">
          <span className="control-label">Before / After Comparison</span>
          <div className="segmented-row comparison-row" role="group" aria-label="Survey comparison view">
            {(
              [
                { id: 'original-survey', label: 'Original Survey' },
                { id: 'overlay', label: 'Overlay' },
                { id: 'extracted-base', label: 'Extracted Site Base' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className="seg-btn"
                aria-pressed={surveyComparisonMode === opt.id}
                onClick={() => onChangeComparisonMode?.(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Site Photos Upload & Pin List */}
      <div className="drawer-section">
        <div className="section-head">
          <span className="section-label">Site Photos ({site.sitePhotos.length})</span>
          {site.sitePhotos.length > 0 && (
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                setIsSelectingPhotos((prev) => !prev);
                setCheckedPhotoIds(new Set());
                setConfirmBatchDelete(false);
              }}
            >
              {isSelectingPhotos ? 'Cancel' : 'Select'}
            </button>
          )}
        </div>

        <label className="upload-drop-btn" htmlFor={photoInputId}>
          <Camera size={15} aria-hidden="true" />
          <span>Add Site Photos</span>
          <span className="upload-hint">Auto-pins EXIF GPS &amp; compass heading</span>
        </label>
        <input
          id={photoInputId}
          type="file"
          multiple
          className="visually-hidden"
          aria-label="Upload Site Photos"
          accept="image/*,.jpg,.jpeg,.png,.webp,.heic"
          onChange={(e) => {
            void handleSitePhotosChange(e);
          }}
        />

        <p className="drawer-hint">
          Drag pins on the canvas to adjust placement; click any pin to preview photo &amp; notes.
        </p>

        <button
          type="button"
          className="hud-btn"
          disabled={site.sitePhotos.length === 0 || isExtracting || isAnalyzingPhotos}
          onClick={() => {
            void handleAnalyzeSitePhotos();
          }}
        >
          {isAnalyzingPhotos ? (
            <Loader2 size={13} className="spin" aria-hidden="true" />
          ) : (
            <Sparkles size={13} aria-hidden="true" />
          )}
          <span>{isAnalyzingPhotos ? 'Analyzing Site Photos…' : 'Analyze Site Photos'}</span>
        </button>

        {photoAnalysisSummary && (
          <div className="drawer-banner ok" role="status">
            <div className="extraction-summary-body">
              <strong>{photoAnalysisSummary.headline}</strong>
              {photoAnalysisSummary.details && <span>{photoAnalysisSummary.details}</span>}
            </div>
          </div>
        )}

        {isSelectingPhotos && site.sitePhotos.length > 0 && (() => {
          const validIds = new Set(site.sitePhotos.map((p) => p.id));
          const activeCheckedCount = Array.from(checkedPhotoIds).filter((id) =>
            validIds.has(id),
          ).length;
          const allSelected =
            site.sitePhotos.length > 0 && activeCheckedCount === site.sitePhotos.length;

          return (
            <div className="photo-batch-bar">
              <div className="photo-batch-actions">
                <button
                  type="button"
                  className="hud-btn"
                  onClick={() => {
                    if (allSelected) {
                      setCheckedPhotoIds(new Set());
                    } else {
                      setCheckedPhotoIds(new Set(site.sitePhotos.map((p) => p.id)));
                    }
                    setConfirmBatchDelete(false);
                  }}
                >
                  {allSelected ? 'Deselect all' : 'Select all'}
                </button>
                <button
                  type="button"
                  className="hud-btn danger"
                  disabled={activeCheckedCount === 0}
                  onClick={() => setConfirmBatchDelete(true)}
                >
                  <Trash2 size={12} aria-hidden="true" />
                  <span>Delete selected ({activeCheckedCount})</span>
                </button>
              </div>
              {confirmBatchDelete && activeCheckedCount > 0 && (
                <div
                  className="scenario-confirm-box"
                  role="alertdialog"
                  aria-label="Confirm delete selected Site Photos"
                >
                  <p className="scenario-popover-note">
                    Remove {activeCheckedCount} selected Site Photo
                    {activeCheckedCount === 1 ? '' : 's'}?
                  </p>
                  <div className="scenario-archive-actions">
                    <button
                      type="button"
                      className="hud-btn"
                      onClick={() => setConfirmBatchDelete(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="hud-btn danger"
                      onClick={() => {
                        const toRemove = Array.from(checkedPhotoIds).filter((id) =>
                          validIds.has(id),
                        );
                        dispatch({ type: 'DELETE_SITE_PHOTOS', photoIds: toRemove });
                        setCheckedPhotoIds(new Set());
                        setConfirmBatchDelete(false);
                        setIsSelectingPhotos(false);
                      }}
                    >
                      Delete {activeCheckedCount} Photo{activeCheckedCount === 1 ? '' : 's'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        <ul className="photo-list" aria-label="Uploaded Site Photos">
          {site.sitePhotos.map((photo, idx) => {
            const isSelected = photo.id === selectedPhotoId;
            const isChecked = checkedPhotoIds.has(photo.id);
            const toggleChecked = () => {
              setCheckedPhotoIds((prev) => {
                const next = new Set(prev);
                if (next.has(photo.id)) {
                  next.delete(photo.id);
                } else {
                  next.add(photo.id);
                }
                return next;
              });
              setConfirmBatchDelete(false);
            };

            return (
              <li key={photo.id}>
                {isSelectingPhotos ? (
                  <label className={isChecked ? 'photo-list-item active' : 'photo-list-item'}>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      aria-label={`Select ${photo.title}`}
                      onChange={toggleChecked}
                    />
                    <span className="photo-num mono-val">{idx + 1}</span>
                    <span className="photo-item-body">
                      <span className="photo-item-title">{photo.title}</span>
                      <span className="photo-item-meta">
                        {photo.exifClamped
                          ? 'GPS off-site · clamped'
                          : photo.exifDetected
                            ? `EXIF · ${Math.round(photo.headingDeg)}°`
                            : `Manual pin · ${Math.round(photo.headingDeg)}°`}
                      </span>
                    </span>
                  </label>
                ) : (
                  <button
                    type="button"
                    className={isSelected ? 'photo-list-item active' : 'photo-list-item'}
                    onClick={() => onSelectPhoto(photo.id)}
                  >
                    <span className="photo-num mono-val">{idx + 1}</span>
                    <span className="photo-item-body">
                      <span className="photo-item-title">{photo.title}</span>
                      <span className="photo-item-meta">
                        {photo.exifDetected ? (
                          <>
                            <Compass size={11} aria-hidden="true" />
                            <span>
                              EXIF · {Math.round(photo.headingDeg)}°
                              {photo.exifClamped ? ' · GPS off-site (clamped)' : ''}
                            </span>
                          </>
                        ) : (
                          <>
                            <MapPin size={11} aria-hidden="true" />
                            <span>Manual pin · {Math.round(photo.headingDeg)}°</span>
                          </>
                        )}
                      </span>
                    </span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {/* Scale Calibration & Compass North */}
      <div className="drawer-section">
        <div className="section-head">
          <span className="section-label">
            <Ruler size={12} aria-hidden="true" /> Scale &amp; Compass North
          </span>
        </div>

        <label htmlFor={rulerToggleId} className="checkbox-label">
          <input
            id={rulerToggleId}
            type="checkbox"
            checked={showCalibrationRuler}
            onChange={(e) => onToggleCalibrationRuler?.(e.target.checked)}
          />
          <span>Show 2-point calibration ruler</span>
        </label>

        <div className="metric-grid">
          <div className="metric-box">
            <span className="metric-label">Ruler Span</span>
            <span className="metric-value mono-val">{formatLength(measuredSpanFt, units, 1)}</span>
          </div>
          <div className="metric-box">
            <span className="metric-label">Scale Factor</span>
            <span className="metric-value mono-val">{scaleFactor.toFixed(2)}×</span>
          </div>
        </div>

        <div className="scenario-form-row">
          <div className="control-row">
            <label htmlFor={knownDistanceId} className="control-label">
              Known Survey Distance (ft)
            </label>
            <input
              id={knownDistanceId}
              type="number"
              min={1}
              max={2000}
              step={1}
              value={site.calibration.knownDistanceFt}
              onChange={(e) => {
                const v = Number.parseFloat(e.target.value);
                if (Number.isFinite(v) && v > 0) {
                  dispatch({ type: 'SET_KNOWN_DISTANCE', knownDistanceFt: v });
                }
              }}
            />
          </div>
          <button
            type="button"
            className="hud-btn primary"
            disabled={Math.abs(scaleFactor - 1) <= 0.001}
            onClick={() => dispatch({ type: 'APPLY_SCALE_CALIBRATION' })}
            title="Rescale Site Base geometry to match Known Survey Distance"
          >
            Apply Scale
          </button>
        </div>

        <div className="control-row">
          <div className="control-label-row">
            <label htmlFor={northAngleId} className="control-label">
              Compass North Rotation
            </label>
            <span className="mono-val control-val">{site.northAngleDeg}° CW</span>
          </div>
          <input
            id={northAngleId}
            type="range"
            min={-180}
            max={180}
            step={1}
            value={site.northAngleDeg}
            onChange={(e) =>
              dispatch({
                type: 'SET_NORTH_ANGLE',
                northAngleDeg: Number.parseInt(e.target.value, 10),
              })
            }
          />
        </div>
      </div>

      {/* Property Location & Derived USDA Hardiness Zone */}
      <div className="drawer-section">
        <div className="section-head">
          <span className="section-label">Location &amp; USDA Zone</span>
          <span className="zone-badge mono-val">
            Z{site.usdaZone}
            {site.usdaSubzone}
          </span>
        </div>

        <div className="control-row">
          <label htmlFor={propertyNameId} className="control-label">
            Property Name
          </label>
          <input
            id={propertyNameId}
            type="text"
            value={site.propertyName}
            onChange={(e) =>
              dispatch({ type: 'UPDATE_SITE_META', patch: { propertyName: e.target.value } })
            }
          />
        </div>

        <div className="control-row">
          <label htmlFor={addressId} className="control-label">
            Property Address
          </label>
          <input
            id={addressId}
            type="text"
            value={site.address}
            onChange={(e) =>
              dispatch({ type: 'UPDATE_SITE_META', patch: { address: e.target.value } })
            }
          />
        </div>

        <div className="inline-inputs">
          <div className="control-row">
            <label htmlFor={latId} className="control-label">
              Latitude (°N)
            </label>
            <input
              id={latId}
              type="number"
              step={0.01}
              value={site.latitude}
              onChange={(e) => {
                const lat = Number.parseFloat(e.target.value);
                if (Number.isFinite(lat)) {
                  const derived = deriveUsdaZoneFromLatitude(lat);
                  dispatch({
                    type: 'UPDATE_SITE_META',
                    patch: {
                      latitude: lat,
                      usdaZone: derived.usdaZone,
                      usdaSubzone: derived.usdaSubzone,
                    },
                  });
                }
              }}
            />
          </div>

          <div className="control-row">
            <label htmlFor={lonId} className="control-label">
              Longitude (°E/W)
            </label>
            <input
              id={lonId}
              type="number"
              step={0.01}
              value={site.longitude}
              onChange={(e) => {
                const lon = Number.parseFloat(e.target.value);
                if (Number.isFinite(lon)) {
                  dispatch({ type: 'UPDATE_SITE_META', patch: { longitude: lon } });
                }
              }}
            />
          </div>
        </div>

        <div className="inline-inputs">
          <div className="control-row">
            <label htmlFor={zoneId} className="control-label">
              USDA Zone
            </label>
            <input
              id={zoneId}
              type="number"
              min={3}
              max={11}
              step={1}
              value={site.usdaZone}
              onChange={(e) => {
                const z = Number.parseInt(e.target.value, 10);
                if (Number.isFinite(z)) {
                  dispatch({
                    type: 'UPDATE_SITE_META',
                    patch: { usdaZone: Math.max(3, Math.min(11, z)) },
                  });
                }
              }}
            />
          </div>

          <div className="control-row">
            <label htmlFor={subzoneId} className="control-label">
              USDA Subzone
            </label>
            <select
              id={subzoneId}
              value={site.usdaSubzone}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_SITE_META',
                  patch: { usdaSubzone: e.target.value as 'a' | 'b' },
                })
              }
            >
              <option value="a">a</option>
              <option value="b">b</option>
            </select>
          </div>
        </div>
      </div>

      {onClearSiteBase && (
        <div className="drawer-section">
          <div className="section-head">
            <span className="section-label">Reset Site Base</span>
          </div>
          {!confirmClearSiteBase ? (
            <button
              type="button"
              className="hud-btn danger"
              onClick={() => setConfirmClearSiteBase(true)}
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>Clear Site Base</span>
            </button>
          ) : (
            <div
              className="scenario-confirm-box"
              role="alertdialog"
              aria-label="Confirm clear Site Base"
            >
              <p className="scenario-popover-note">
                Clears the current Property Survey, Site Photos, extracted geometry, and Design
                Scenarios (custom Plant Species are kept). Export a .gardenbeaver archive first to
                save your work.
              </p>
              <div className="scenario-archive-actions">
                <button
                  type="button"
                  className="hud-btn"
                  onClick={() => setConfirmClearSiteBase(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="hud-btn danger"
                  onClick={() => {
                    onClearSiteBase();
                    setConfirmClearSiteBase(false);
                  }}
                >
                  Confirm Clear Site Base
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
