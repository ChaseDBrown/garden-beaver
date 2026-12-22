import React, { useEffect, useId, useLayoutEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, Plus, X } from 'lucide-react';
import { QUICK_TOUR_STEPS, type QuickTourStep } from '../../constants/quickTourSteps';

export interface QuickTourOverlayProps {
  open: boolean;
  stepIndex: number;
  isReturning: boolean;
  onStepChange: (nextIndex: number) => void;
  onFinishExplore: () => void;
  onStartMyProperty: () => void;
  onSkip: () => void;
}

interface SpotlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function measureTarget(step: QuickTourStep): SpotlightRect | null {
  const el =
    document.querySelector(step.targetSelector) ??
    (step.fallbackSelector ? document.querySelector(step.fallbackSelector) : null);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  };
}

function computeCardPosition(rect: SpotlightRect | null): React.CSSProperties {
  if (!rect || typeof window === 'undefined') {
    return {};
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cardWidth = Math.min(360, vw - 32);
  const margin = 14;

  // Prefer placing below or above, or to the right for left-side drawers/rails.
  let left = rect.left + rect.width / 2 - cardWidth / 2;
  let top = rect.top + rect.height + margin;

  if (rect.width < vw * 0.45 && rect.left < vw * 0.35 && rect.left + rect.width + cardWidth + margin * 2 < vw) {
    left = rect.left + rect.width + margin;
    top = Math.max(16, Math.min(rect.top + 12, vh - 240));
  } else if (top + 220 > vh) {
    top = Math.max(16, rect.top - 220 - margin);
  }

  left = Math.max(16, Math.min(left, vw - cardWidth - 16));
  top = Math.max(16, Math.min(top, vh - 220));

  return {
    position: 'fixed',
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
    inlineSize: `${Math.round(cardWidth)}px`,
  };
}

export const QuickTourOverlay: React.FC<QuickTourOverlayProps> = ({
  open,
  stepIndex,
  isReturning,
  onStepChange,
  onFinishExplore,
  onStartMyProperty,
  onSkip,
}) => {
  const titleId = useId();
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);

  const clampedIndex = Math.max(0, Math.min(stepIndex, QUICK_TOUR_STEPS.length - 1));
  const step = QUICK_TOUR_STEPS[clampedIndex]!;
  const isFirst = clampedIndex === 0;
  const isLast = clampedIndex === QUICK_TOUR_STEPS.length - 1;

  useLayoutEffect(() => {
    if (!open) return;

    const update = () => {
      setTargetRect(measureTarget(step));
    };

    update();
    const raf = window.requestAnimationFrame(update);
    window.addEventListener('resize', update);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', update);
    };
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onSkip]);

  if (!open) return null;

  const cardStyle = computeCardPosition(targetRect);

  return (
    <div
      className="quick-tour-overlay"
      data-hud="quick-tour"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="quick-tour-backdrop"
        aria-hidden="true"
        onClick={onSkip}
      />

      {targetRect && (
        <div
          className="quick-tour-spotlight"
          aria-hidden="true"
          style={{
            left: `${Math.round(targetRect.left - 6)}px`,
            top: `${Math.round(targetRect.top - 6)}px`,
            width: `${Math.round(targetRect.width + 12)}px`,
            height: `${Math.round(targetRect.height + 12)}px`,
          }}
        />
      )}

      <div className="quick-tour-card" style={cardStyle}>
        <div className="quick-tour-header">
          <span className="quick-tour-step-badge mono-val">
            Step {clampedIndex + 1} of {QUICK_TOUR_STEPS.length}
          </span>
          <button
            type="button"
            className="icon-close-btn"
            aria-label="Close Quick Tour"
            onClick={onSkip}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <h2 id={titleId} className="quick-tour-title">
          {step.title}
        </h2>
        <p className="quick-tour-body">{step.description}</p>

        <div className="quick-tour-footer">
          <button type="button" className="btn-ghost" onClick={onSkip}>
            Skip
          </button>

          <div className="quick-tour-nav">
            {!isFirst && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onStepChange(clampedIndex - 1)}
              >
                <ArrowLeft size={13} aria-hidden="true" />
                <span>Back</span>
              </button>
            )}

            {!isLast ? (
              <button
                type="button"
                className="btn-primary"
                onClick={() => onStepChange(clampedIndex + 1)}
              >
                <span>Next</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onStartMyProperty}
                >
                  <Plus size={13} aria-hidden="true" />
                  <span>Start My Property</span>
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={onFinishExplore}
                >
                  <Compass size={13} aria-hidden="true" />
                  <span>{isReturning ? 'Resume Workspace' : 'Explore Sample'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
