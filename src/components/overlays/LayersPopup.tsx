import React, { useId } from 'react';
import { Layers, X } from 'lucide-react';
import type { CanvasViewPrefs } from '../../services/canvasViewPrefs';
import type { WorkflowTab } from '../../types/domain';

export interface LayersPopupProps {
  activeTab: WorkflowTab;
  prefs: CanvasViewPrefs;
  onChangePrefs: (patch: Partial<CanvasViewPrefs>) => void;
  onClose: () => void;
}

export const LayersPopup: React.FC<LayersPopupProps> = ({
  activeTab,
  prefs,
  onChangePrefs,
  onClose,
}) => {
  const sunMapId = useId();
  const slopeZonesId = useId();
  const plantsId = useId();
  const structuresId = useId();
  const areasId = useId();

  return (
    <section
      className={
        activeTab === 'site-review'
          ? 'floating-card dock-popover layers-popover in-site-review'
          : 'floating-card dock-popover layers-popover'
      }
      data-hud="layers-popover"
      aria-label="Canvas layers and labels"
    >
      <header className="popover-header">
        <div className="popover-title-row">
          <Layers size={15} aria-hidden="true" />
          <h2>Layers</h2>
        </div>
        <button
          type="button"
          className="icon-close-btn"
          aria-label="Close Layers controls"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </header>

      <div className="popover-body">
        <div className="layers-group">
          <span className="section-label">Overlays</span>
          {activeTab !== 'site-review' && (
            <label className="check-row" htmlFor={sunMapId}>
              <input
                id={sunMapId}
                type="checkbox"
                checked={prefs.showSunMap}
                onChange={() => onChangePrefs({ showSunMap: !prefs.showSunMap })}
              />
              <span>Sun Map</span>
            </label>
          )}
          <label className="check-row" htmlFor={slopeZonesId}>
            <input
              id={slopeZonesId}
              type="checkbox"
              checked={prefs.showSlopeZones}
              onChange={() => onChangePrefs({ showSlopeZones: !prefs.showSlopeZones })}
            />
            <span>Slope Zones</span>
          </label>
        </div>

        <div className="layers-group">
          <span className="section-label">Labels</span>
          <label className="check-row" htmlFor={plantsId}>
            <input
              id={plantsId}
              type="checkbox"
              checked={prefs.showPlantLabels}
              onChange={() => onChangePrefs({ showPlantLabels: !prefs.showPlantLabels })}
            />
            <span>Plants</span>
          </label>
          <label className="check-row" htmlFor={structuresId}>
            <input
              id={structuresId}
              type="checkbox"
              checked={prefs.showStructureLabels}
              onChange={() => onChangePrefs({ showStructureLabels: !prefs.showStructureLabels })}
            />
            <span>Structures</span>
          </label>
          <label className="check-row" htmlFor={areasId}>
            <input
              id={areasId}
              type="checkbox"
              checked={prefs.showAreaLabels}
              onChange={() => onChangePrefs({ showAreaLabels: !prefs.showAreaLabels })}
            />
            <span>Areas</span>
          </label>
        </div>

        <p className="layers-popover-note">
          Hovered or selected items always display their label.
        </p>
      </div>
    </section>
  );
};
