import React, { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Compass,
  Eye,
  Layers,
  MapPin,
  Ruler,
  Sparkles,
} from 'lucide-react';
import { SiteBase, SitePhoto, UnitSystem } from '../types';
import { distance, formatLength } from '../engine/geometry';
import { SitePhotoIllustration } from './SitePhotoIllustration';

interface TabImportReviewProps {
  site: SiteBase;
  units: UnitSystem;
  siteReviewComplete: boolean;
  onCompleteSiteReview: () => void;
  onCloseSiteReview: () => void;
  surveyOpacity: number;
  onSurveyOpacityChange: (val: number) => void;
  aiCleaned: boolean;
  onToggleAiCleaned: (cleaned: boolean) => void;
  showCalibrationRuler: boolean;
  onToggleCalibrationRuler: (v: boolean) => void;
  selectedPhotoId: string | null;
  onSelectPhoto: (id: string | null) => void;
  onChangePhotoHeading: (photoId: string, deg: number) => void;
  onChangeNorthAngle: (deg: number) => void;
  onChangeKnownDistance: (ft: number) => void;
  onUpdateAddressMeta: (address: string, lat: number, lon: number, zone: number) => void;
}

export const TabImportReview: React.FC<TabImportReviewProps> = ({
  site,
  units,
  siteReviewComplete,
  onCompleteSiteReview,
  onCloseSiteReview,
  surveyOpacity,
  onSurveyOpacityChange,
  aiCleaned,
  onToggleAiCleaned,
  showCalibrationRuler,
  onToggleCalibrationRuler,
  selectedPhotoId,
  onSelectPhoto,
  onChangePhotoHeading,
  onChangeNorthAngle,
  onChangeKnownDistance,
  onUpdateAddressMeta,
}) => {
  const [simulatingAi, setSimulatingAi] = useState(false);

  const selectedPhoto: SitePhoto | undefined = site.sitePhotos.find(
    (p) => p.id === selectedPhotoId,
  );

  const measuredSpan = distance(site.calibration.p1, site.calibration.p2);
  const scaleRatio = site.calibration.knownDistanceFt / Math.max(0.1, measuredSpan);

  const handleRunSimulatedExtraction = () => {
    setSimulatingAi(true);
    setTimeout(() => {
      onToggleAiCleaned(true);
      onSurveyOpacityChange(0.32);
      setSimulatingAi(false);
    }, 650);
  };

  return (
    <div className="sidebar-stack">
      <div className="site-review-banner">
        <div>
          <strong>Site Review</strong>
          <p className="micro-caption">
            Verify extracted survey vectors, scale, compass North, and photos. Once done, this step
            tucks away in the top bar.
          </p>
        </div>
        <div className="tool-btn-row">
          <button type="button" className="btn-primary flex-1" onClick={onCompleteSiteReview}>
            <CheckCircle2 size={14} />{' '}
            {siteReviewComplete ? 'Save & Return to Map' : 'Mark Site Review Complete'}
          </button>
          <button type="button" className="btn-ghost" onClick={onCloseSiteReview}>
            Close
          </button>
        </div>
      </div>

      {/* 1. First-Pass AI Cleanup (Mocked) */}
      <section className="panel-card">
        <div className="panel-header">
          <Sparkles size={16} />
          <h2>Survey &amp; Photo Extraction</h2>
          <span className="pill pill-muted">Mock Fixture</span>
        </div>
        <p className="panel-hint">
          In production, your local VLM (e.g. Qwen4-35B GGUF) or BYOK cloud API parses PDF/image
          surveys and strips easements, setbacks, and stamps into clean vectors.
        </p>

        <div className="segmented-row" role="group" aria-label="Survey cleanup view">
          <button
            type="button"
            className={!aiCleaned ? 'seg-btn active' : 'seg-btn'}
            onClick={() => {
              onToggleAiCleaned(false);
              onSurveyOpacityChange(0.95);
            }}
          >
            Raw Survey Clutter
          </button>
          <button
            type="button"
            className={aiCleaned ? 'seg-btn active' : 'seg-btn'}
            onClick={() => {
              onToggleAiCleaned(true);
              onSurveyOpacityChange(0.32);
            }}
          >
            AI Cleaned Vectors
          </button>
        </div>

        <button
          type="button"
          className="btn-primary full-width"
          onClick={handleRunSimulatedExtraction}
          disabled={simulatingAi}
        >
          <Sparkles size={15} />
          {simulatingAi ? 'Extracting footprints, scale & north…' : 'Re-run Simulated AI Extraction'}
        </button>

        <div className="control-row">
          <label htmlFor="survey-opacity" className="control-label">
            <Eye size={14} /> Survey Underlay Opacity
            <span className="mono-val">{Math.round(surveyOpacity * 100)}%</span>
          </label>
          <input
            id="survey-opacity"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={surveyOpacity}
            onChange={(e) => onSurveyOpacityChange(parseFloat(e.target.value))}
          />
        </div>

        <p className="micro-caption">
          Click any structure, existing tree/shrub, lot corner, or photo pin on the map to reshape,
          reposition, edit, or delete it.
        </p>
      </section>

      {/* 2. Scale Calibration & Compass North */}
      <section className="panel-card">
        <div className="panel-header">
          <Ruler size={16} />
          <h2>Scale &amp; Compass North</h2>
        </div>

        <label className="toggle-row">
          <input
            type="checkbox"
            checked={showCalibrationRuler}
            onChange={(e) => onToggleCalibrationRuler(e.target.checked)}
          />
          <span>Show 2-point calibration ruler on canvas (drag endpoints)</span>
        </label>

        <div className="metric-grid">
          <div className="metric-box">
            <span className="metric-label">Ruler Span</span>
            <span className="metric-value mono-val">{formatLength(measuredSpan, units)}</span>
          </div>
          <div className="metric-box">
            <span className="metric-label">Scale Factor</span>
            <span className="metric-value mono-val">{scaleRatio.toFixed(2)}×</span>
          </div>
        </div>

        <div className="control-row">
          <label htmlFor="known-distance" className="control-label">
            Known Survey Distance (ft)
          </label>
          <input
            id="known-distance"
            type="number"
            min={10}
            max={500}
            step={1}
            value={site.calibration.knownDistanceFt}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (!Number.isNaN(v) && v >= 5) onChangeKnownDistance(v);
            }}
          />
        </div>

        <div className="control-row">
          <label htmlFor="north-angle" className="control-label">
            <Compass size={14} /> Compass North Rotation
            <span className="mono-val">{site.northAngleDeg}° CW</span>
          </label>
          <input
            id="north-angle"
            type="range"
            min={-180}
            max={180}
            step={1}
            value={site.northAngleDeg}
            onChange={(e) => onChangeNorthAngle(parseInt(e.target.value, 10))}
          />
        </div>
      </section>

      {/* 3. Location & Hardiness Metadata */}
      <section className="panel-card">
        <div className="panel-header">
          <MapPin size={16} />
          <h2>Extracted Location &amp; Zone</h2>
        </div>
        <div className="control-row">
          <label htmlFor="site-address" className="control-label">
            Address (from Title Block)
          </label>
          <input
            id="site-address"
            type="text"
            value={site.address}
            onChange={(e) =>
              onUpdateAddressMeta(e.target.value, site.latitude, site.longitude, site.usdaZone)
            }
          />
        </div>
        <div className="inline-inputs">
          <div className="control-row">
            <label htmlFor="site-lat" className="control-label">Lat (°N)</label>
            <input
              id="site-lat"
              type="number"
              step={0.01}
              value={site.latitude}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (!Number.isNaN(v)) onUpdateAddressMeta(site.address, v, site.longitude, site.usdaZone);
              }}
            />
          </div>
          <div className="control-row">
            <label htmlFor="site-lon" className="control-label">Lon (°W)</label>
            <input
              id="site-lon"
              type="number"
              step={0.01}
              value={site.longitude}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (!Number.isNaN(v)) onUpdateAddressMeta(site.address, site.latitude, v, site.usdaZone);
              }}
            />
          </div>
          <div className="control-row">
            <label htmlFor="site-zone" className="control-label">USDA</label>
            <input
              id="site-zone"
              type="number"
              min={3}
              max={11}
              value={site.usdaZone}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (!Number.isNaN(v)) onUpdateAddressMeta(site.address, site.latitude, site.longitude, v);
              }}
            />
          </div>
        </div>
      </section>

      {/* 4. Site Photos & Extracted Insights */}
      <section className="panel-card">
        <div className="panel-header">
          <Camera size={16} />
          <h2>Pinned Site Photos ({site.sitePhotos.length})</h2>
        </div>
        <div className="photo-pill-list">
          {site.sitePhotos.map((photo, idx) => (
            <button
              key={photo.id}
              type="button"
              className={selectedPhotoId === photo.id ? 'photo-list-item active' : 'photo-list-item'}
              onClick={() => onSelectPhoto(selectedPhotoId === photo.id ? null : photo.id)}
            >
              <span className="photo-badge">{idx + 1}</span>
              <span className="photo-item-text">
                <strong>{photo.title}</strong>
                <small>{photo.exifDetected ? 'EXIF GPS + Heading' : 'Manual pin'}</small>
              </span>
            </button>
          ))}
        </div>

        {selectedPhoto && (
          <div className="photo-detail-card">
            <SitePhotoIllustration sceneKey={selectedPhoto.sceneKey} />
            <div className="photo-meta-line">
              <span>{selectedPhoto.capturedNote}</span>
            </div>
            <div className="control-row" style={{ padding: '7px 9px 2px' }}>
              <label htmlFor="photo-heading" className="control-label">
                Camera Heading (drag pin to move)
                <span className="mono-val">{selectedPhoto.headingDeg}°</span>
              </label>
              <input
                id="photo-heading"
                type="range"
                min={0}
                max={359}
                step={5}
                value={selectedPhoto.headingDeg}
                onChange={(e) =>
                  onChangePhotoHeading(selectedPhoto.id, parseInt(e.target.value, 10))
                }
              />
            </div>
            <ul className="insight-list">
              {selectedPhoto.extractedInsights.map((insight, i) => (
                <li key={i}>
                  <CheckCircle2 size={13} className="insight-icon" />
                  <span>{insight}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Extracted Layer Summary */}
      <section className="panel-card compact">
        <div className="panel-header">
          <Layers size={16} />
          <h2>Site Base Summary</h2>
        </div>
        <div className="summary-chips">
          <span className="chip">{site.obstacles.length} Obstacles</span>
          <span className="chip">{site.existingFeatures.length} Existing Plantings</span>
          <span className="chip">{site.slopeZones.length} Slope Zones</span>
          <span className="chip">Zone {site.usdaZone}{site.usdaSubzone}</span>
        </div>
      </section>
    </div>
  );
};
