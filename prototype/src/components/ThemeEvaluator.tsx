import React, { useEffect } from 'react';
import { ChevronLeft, ChevronRight, Palette, Type, X } from 'lucide-react';
import {
  COLOR_THEMES,
  ColorTheme,
  FONT_PAIRINGS,
  FontPairing,
  FontPairingId,
  ThemeId,
} from '../utils/themes';

interface ThemeEvaluatorProps {
  open: boolean;
  onClose: () => void;
  activeTheme: ColorTheme;
  activeFont: FontPairing;
  onSelectTheme: (id: ThemeId, alsoApplyDefaultFont?: boolean) => void;
  onSelectFont: (id: FontPairingId) => void;
}

export const ThemeEvaluator: React.FC<ThemeEvaluatorProps> = ({
  open,
  onClose,
  activeTheme,
  activeFont,
  onSelectTheme,
  onSelectFont,
}) => {
  const themeIndex = COLOR_THEMES.findIndex((t) => t.id === activeTheme.id);

  const cycleTheme = (delta: number) => {
    const next = COLOR_THEMES[(themeIndex + delta + COLOR_THEMES.length) % COLOR_THEMES.length];
    onSelectTheme(next.id, true);
  };

  // Left/Right arrow keys cycle themes when evaluator is open and no text input is focused
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        cycleTheme(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        cycleTheme(-1);
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, themeIndex]);

  if (!open) return null;

  return (
    <aside className="floating-card theme-evaluator" aria-label="Color scheme and font evaluator">
      <div className="popup-head">
        <div className="theme-eval-title">
          <Palette size={15} />
          <h3>Color Schemes &amp; Fonts</h3>
        </div>
        <div className="tool-btn-row">
          <button
            type="button"
            className="icon-btn"
            onClick={() => cycleTheme(-1)}
            aria-label="Previous theme"
            title="Previous theme (←)"
          >
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => cycleTheme(1)}
            aria-label="Next theme"
            title="Next theme (→)"
          >
            <ChevronRight size={15} />
          </button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close evaluator">
            <X size={15} />
          </button>
        </div>
      </div>

      <p className="micro-caption">
        Pick a color scheme or press <kbd>←</kbd> <kbd>→</kbd> to flip live across the map, then mix
        &amp; match any font pairing below.
      </p>

      {/* Color Scheme Cards */}
      <div className="theme-section-label">
        <Palette size={12} /> Color Schemes ({COLOR_THEMES.length})
      </div>
      <div className="theme-list">
        {COLOR_THEMES.map((t) => {
          const isSelected = t.id === activeTheme.id;
          return (
            <button
              key={t.id}
              type="button"
              className={isSelected ? 'theme-option active' : 'theme-option'}
              onClick={() => onSelectTheme(t.id, true)}
            >
              <div className="swatch-strip" aria-hidden="true">
                {t.previewSwatches.map((hex, i) => (
                  <span key={i} style={{ backgroundColor: hex }} />
                ))}
              </div>
              <div className="theme-option-body">
                <strong>{t.name}</strong>
                <small>{t.tagline}</small>
              </div>
            </button>
          );
        })}
      </div>

      {/* Font Pairing Cards (each rendered in its own fonts!) */}
      <div className="theme-section-label">
        <Type size={12} /> Font Pairings ({FONT_PAIRINGS.length})
      </div>
      <div className="font-list">
        {FONT_PAIRINGS.map((fp) => {
          const isSelected = fp.id === activeFont.id;
          return (
            <button
              key={fp.id}
              type="button"
              className={isSelected ? 'font-option active' : 'font-option'}
              onClick={() => onSelectFont(fp.id)}
            >
              <strong style={{ fontFamily: fp.headingFont }}>{fp.name}</strong>
              <small style={{ fontFamily: fp.bodyFont }}>{fp.summary}</small>
              <span className="font-sample-mono" style={{ fontFamily: fp.monoFont }}>
                72.0 ft · 6.4 hrs/day · Zone 8a
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
};
