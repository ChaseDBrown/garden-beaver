import React, { useId, useRef } from 'react';
import {
  Compass,
  FileUp,
  Flower2,
  Map as MapIcon,
  Plus,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useLightDismissDialog } from '../../hooks/useLightDismissDialog';

export interface WelcomeModalProps {
  open: boolean;
  isReturning: boolean;
  isArchiveBusy?: boolean;
  archiveError?: string | null;
  onDismiss: () => void;
  onStartMyProperty: () => void;
  onStartTour: () => void;
  onImportArchiveFile: (file: File) => void;
}

export const WelcomeModal: React.FC<WelcomeModalProps> = ({
  open,
  isReturning,
  isArchiveBusy = false,
  archiveError = null,
  onDismiss,
  onStartMyProperty,
  onStartTour,
  onImportArchiveFile,
}) => {
  const titleId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { dialogRef } = useLightDismissDialog({
    isOpen: open,
    onClose: onDismiss,
    lightDismiss: true,
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      onImportArchiveFile(file);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="gb-modal welcome-modal"
      data-hud="welcome-modal"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="modal-card">
        <header className="modal-header">
          <div>
            <h1 id={titleId} className="modal-title">
              Welcome to GardenBeaver
            </h1>
            <p className="modal-subtitle">
              Turn your Property Survey and Site Photos into a scaled, sunlight-aware Planting Plan.
            </p>
          </div>
          <button
            type="button"
            className="icon-close-btn"
            aria-label="Close Welcome"
            onClick={onDismiss}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="modal-body welcome-body">
          <ol className="welcome-steps" aria-label="GardenBeaver workflow overview">
            <li className="welcome-step">
              <span className="welcome-step-icon" aria-hidden="true">
                <MapIcon size={16} />
              </span>
              <div>
                <strong>Site Review</strong>
                <p>
                  Upload a Property Survey and Site Photos, calibrate real-world scale and compass
                  North, and verify Obstacles and Existing Features.
                </p>
              </div>
            </li>
            <li className="welcome-step">
              <span className="welcome-step-icon" aria-hidden="true">
                <Sun size={16} />
              </span>
              <div>
                <strong>Sun Map &amp; Garden Beds</strong>
                <p>
                  Inspect estimated daily sunlight hours across seasons and draw curved or polygonal
                  Garden Beds.
                </p>
              </div>
            </li>
            <li className="welcome-step">
              <span className="welcome-step-icon" aria-hidden="true">
                <Flower2 size={16} />
              </span>
              <div>
                <strong>Planting &amp; Export</strong>
                <p>
                  Place Plant Species, check Canopy Sun Exposure and Clearance Violations, compare
                  Design Scenarios, and export your Planting Plan and Plant Schedule.
                </p>
              </div>
            </li>
          </ol>

          <div className="welcome-actions">
            <button type="button" className="btn-primary welcome-primary-btn" onClick={onDismiss}>
              <Compass size={15} aria-hidden="true" />
              <span>{isReturning ? 'Resume Workspace' : 'Explore Sample Property'}</span>
            </button>

            <div className="welcome-secondary-row">
              <button
                type="button"
                className="btn-secondary"
                onClick={onStartMyProperty}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Start My Property</span>
              </button>

              <button
                type="button"
                className="btn-secondary"
                onClick={onStartTour}
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>Take a Quick Tour</span>
              </button>
            </div>
          </div>

          {archiveError && (
            <p className="welcome-error" role="alert">
              {archiveError}
            </p>
          )}

          <div className="welcome-footer">
            <input
              ref={fileInputRef}
              type="file"
              accept=".gardenbeaver,.json,application/json"
              className="sr-only"
              aria-label="Import Project Archive file"
              onChange={handleFileChange}
            />
            <button
              type="button"
              className="welcome-import-link"
              disabled={isArchiveBusy}
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp size={13} aria-hidden="true" />
              <span>{isArchiveBusy ? 'Importing Archive…' : 'Import Project Archive'}</span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
};
