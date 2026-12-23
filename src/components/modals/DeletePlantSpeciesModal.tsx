import React from 'react';
import { X } from 'lucide-react';
import { useLightDismissDialog } from '../../hooks/useLightDismissDialog';
import type { PlantSpecies } from '../../types/domain';

export interface DeletePlantSpeciesModalProps {
  isOpen: boolean;
  species: PlantSpecies;
  /** Number of existing Plant Placements across all Design Scenarios that will be removed. */
  placementCount: number;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Destructive confirmation for deleting a custom Plant Species. States plainly
 * how many placements will go with it; confirming deletes the species and
 * cascades every placement across all Design Scenarios.
 */
export const DeletePlantSpeciesModal: React.FC<DeletePlantSpeciesModalProps> = ({
  isOpen,
  species,
  placementCount,
  onCancel,
  onConfirm,
}) => {
  const titleId = React.useId();
  const { dialogRef, closeDialog } = useLightDismissDialog({
    isOpen,
    lightDismiss: true,
    onClose: (returnValue) => {
      if (returnValue !== 'confirmed') {
        onCancel();
      }
    },
  });

  return (
    <dialog
      ref={dialogRef}
      className="gb-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <div>
          <h1 id={titleId} className="dialog-title">
            Delete {species.commonName}?
          </h1>
          <p className="dialog-subtitle">
            {placementCount === 0
              ? 'This Plant Species is not planted anywhere, so nothing else will change.'
              : `${placementCount} existing Plant ${placementCount === 1 ? 'Placement' : 'Placements'} across all Design Scenarios will also be removed. This can't be undone.`}
          </p>
        </div>
        <button
          type="button"
          className="icon-close-btn"
          aria-label="Close delete dialog"
          onClick={() => closeDialog('cancel')}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="dialog-actions">
        <button type="button" className="btn-secondary" onClick={() => closeDialog('cancel')}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-danger-ghost"
          onClick={() => {
            closeDialog('confirmed');
            onConfirm();
          }}
        >
          Delete
        </button>
      </div>
    </dialog>
  );
};
