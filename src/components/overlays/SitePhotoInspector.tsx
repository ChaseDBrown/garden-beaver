import React, { useId } from 'react';
import { Camera, Compass, MapPin, Trash2, X } from 'lucide-react';
import type { SitePhoto } from '../../types/domain';
import { normalizeDegrees } from '../../utils/exif';

export interface SitePhotoInspectorProps {
  photo: SitePhoto;
  photoIndex: number;
  photoUrl: string | undefined;
  northAngleDeg: number;
  hasChipBar?: boolean;
  isPlacingPin?: boolean;
  onTogglePlacePin?: () => void;
  onUpdatePhoto: (photoId: string, patch: Partial<SitePhoto>) => void;
  onDeletePhoto: (photoId: string) => void;
  onClose: () => void;
}

const CARDINAL_LABELS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

function formatCompassDirection(screenHeadingDeg: number, northAngleDeg: number): string {
  const compassDeg = normalizeDegrees(screenHeadingDeg - northAngleDeg);
  const idx = Math.round(compassDeg / 22.5) % 16;
  return `${Math.round(screenHeadingDeg)}° · ${CARDINAL_LABELS[idx] ?? 'N'}`;
}

export const SitePhotoInspector: React.FC<SitePhotoInspectorProps> = ({
  photo,
  photoIndex,
  photoUrl,
  northAngleDeg,
  hasChipBar = false,
  isPlacingPin = false,
  onTogglePlacePin,
  onUpdatePhoto,
  onDeletePhoto,
  onClose,
}) => {
  const titleId = useId();
  const headingId = useId();
  const notesId = useId();

  const exifLabel = photo.exifDetected
    ? photo.exifLatitude !== undefined && photo.exifLongitude !== undefined
      ? 'EXIF GPS & Compass'
      : 'EXIF Compass Detected'
    : 'Manual Placement (No EXIF)';

  return (
    <aside
      className={
        hasChipBar
          ? 'floating-card right-popup site-photo-inspector has-chip-bar'
          : 'floating-card right-popup site-photo-inspector'
      }
      data-hud="inspector-popup"
      aria-label={`Site Photo preview: ${photo.title}`}
    >
      <header className="card-header">
        <div className="inspector-heading-group">
          <span className="photo-num mono-val">{photoIndex + 1}</span>
          <div className="inspector-title-wrap">
            <label htmlFor={titleId} className="visually-hidden">
              Site Photo title
            </label>
            <input
              id={titleId}
              type="text"
              className="inspector-title-input"
              value={photo.title}
              onChange={(e) => onUpdatePhoto(photo.id, { title: e.target.value })}
            />
          </div>
        </div>
        <button
          type="button"
          className="chip-icon-btn"
          aria-label="Close Site Photo preview"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </header>

      <div className="photo-preview-frame">
        {photoUrl ? (
          <img
            src={photoUrl}
            alt={photo.title}
            className="photo-preview-img"
          />
        ) : (
          <div className="photo-preview-placeholder">
            <Camera size={24} aria-hidden="true" />
            <span>Sample Site Photo</span>
            <span className="placeholder-sub">
              Upload your own photos in Site Review to view full-res imagery.
            </span>
          </div>
        )}
      </div>

      <div className="photo-status-row">
        <span className={photo.exifDetected ? 'status-badge ok' : 'status-badge warn'}>
          {photo.exifDetected ? (
            <Compass size={12} aria-hidden="true" />
          ) : (
            <MapPin size={12} aria-hidden="true" />
          )}
          <span>{exifLabel}</span>
        </span>
        <span className="mono-val photo-coords">
          ({photo.position.x.toFixed(1)}, {photo.position.y.toFixed(1)}) ft
        </span>
      </div>

      {photo.exifLatitude !== undefined && photo.exifLongitude !== undefined && (
        <div className="photo-gps-line mono-val">
          GPS: {photo.exifLatitude.toFixed(5)}, {photo.exifLongitude.toFixed(5)}
        </div>
      )}

      <div className="control-row">
        <label htmlFor={headingId} className="control-label">
          Facing direction
        </label>
        <input
          id={headingId}
          type="range"
          min={0}
          max={359}
          step={1}
          value={Math.round(normalizeDegrees(photo.headingDeg))}
          onChange={(e) =>
            onUpdatePhoto(photo.id, { headingDeg: Number(e.target.value) })
          }
        />
        <span className="mono-val control-val">
          {formatCompassDirection(photo.headingDeg, northAngleDeg)}
        </span>
      </div>

      <div className="notes-field">
        <label htmlFor={notesId} className="section-label">
          Site notes
        </label>
        <textarea
          id={notesId}
          className="hud-textarea"
          rows={3}
          placeholder="Add sunlight, drainage, or slope observations…"
          value={photo.capturedNote}
          onChange={(e) => onUpdatePhoto(photo.id, { capturedNote: e.target.value })}
        />
      </div>

      {photo.extractedInsights.length > 0 && (
        <div className="insights-box">
          <span className="section-label">Extracted Observations</span>
          <ul className="insights-list">
            {photo.extractedInsights.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      <footer className="inspector-footer">
        {onTogglePlacePin && (
          <button
            type="button"
            className={isPlacingPin ? 'hud-btn primary' : 'hud-btn'}
            aria-pressed={isPlacingPin}
            onClick={onTogglePlacePin}
          >
            <MapPin size={13} aria-hidden="true" />
            <span>{isPlacingPin ? 'Cancel Move' : 'Move Pin'}</span>
          </button>
        )}
        <button
          type="button"
          className="hud-btn danger"
          aria-label="Remove Site Photo"
          onClick={() => onDeletePhoto(photo.id)}
        >
          <Trash2 size={13} aria-hidden="true" />
          <span>Remove Photo</span>
        </button>
      </footer>
    </aside>
  );
};
