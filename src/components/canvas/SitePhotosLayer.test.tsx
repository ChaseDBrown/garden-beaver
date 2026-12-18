import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INITIAL_SITE_BASE } from '../../data/sampleSite';
import { GridAndSurveyLayer } from './GridAndSurveyLayer';
import { SitePhotosLayer } from './SitePhotosLayer';

describe('SitePhotosLayer and Property Survey underlay', () => {
  it('renders numbered Site Photo pins with FOV cones and selects on click', () => {
    const onSelectPhoto = vi.fn();
    const onPinPointerDown = vi.fn();

    const { container } = render(
      <svg viewBox="0 0 80 110">
        <SitePhotosLayer
          sitePhotos={INITIAL_SITE_BASE.sitePhotos}
          selectedPhotoId="photo-2"
          onSelectPhoto={onSelectPhoto}
          onPinPointerDown={onPinPointerDown}
        />
      </svg>,
    );

    const layer = container.querySelector('[data-layer="site-photos"]');
    expect(layer).toBeInTheDocument();

    const pins = container.querySelectorAll('[data-photo-id]');
    expect(pins).toHaveLength(INITIAL_SITE_BASE.sitePhotos.length);
    // Selected pin ("photo-2") renders last so it stays on top of overlapping pins, keeping its original label
    expect(pins[pins.length - 1]).toHaveAttribute('data-photo-id', 'photo-2');
    const hitTarget = container.querySelector('[data-photo-id="photo-1"] [data-pin-hit-target="true"]');
    expect(hitTarget).toBeInTheDocument();

    const firstPin = screen.getByRole('button', {
      name: /Site Photo 1: Front Facade & Mature Maple/i,
    });
    fireEvent.click(firstPin);
    expect(onSelectPhoto).toHaveBeenCalledWith('photo-1');

    fireEvent.pointerDown(firstPin, { clientX: 120, clientY: 200, pointerId: 1 });
    expect(onPinPointerDown).toHaveBeenCalledWith('photo-1', expect.any(Object));
  });

  it('renders rotation handle only on the selected Site Photo and rotates without triggering pin drag', () => {
    const onPinPointerDown = vi.fn();
    const onRotatePointerDown = vi.fn();
    const onNudgeHeading = vi.fn();

    const { container, rerender } = render(
      <svg viewBox="0 0 80 110">
        <SitePhotosLayer
          sitePhotos={INITIAL_SITE_BASE.sitePhotos}
          selectedPhotoId="photo-2"
          onSelectPhoto={vi.fn()}
          onPinPointerDown={onPinPointerDown}
          onRotatePointerDown={onRotatePointerDown}
          onNudgeHeading={onNudgeHeading}
        />
      </svg>,
    );

    expect(
      container.querySelector('[data-photo-rotate-handle="photo-1"]'),
    ).not.toBeInTheDocument();

    const rotateHandle = container.querySelector('[data-photo-rotate-handle="photo-2"]')!;
    expect(rotateHandle).toBeInTheDocument();
    expect(rotateHandle).toHaveAttribute('fill-opacity', '0.16');
    expect(rotateHandle).toHaveAttribute('stroke-opacity', '0.55');
    expect(rotateHandle).not.toHaveAttribute('data-dragging');

    fireEvent.pointerDown(rotateHandle, { clientX: 150, clientY: 160, pointerId: 2 });
    expect(onRotatePointerDown).toHaveBeenCalledWith('photo-2', expect.any(Object));
    expect(onPinPointerDown).not.toHaveBeenCalled();

    const rotateArc = container.querySelector('[data-photo-rotate-arc="photo-2"]')!;
    fireEvent.pointerDown(rotateArc, { clientX: 155, clientY: 165, pointerId: 3 });
    expect(onRotatePointerDown).toHaveBeenCalledTimes(2);
    expect(onPinPointerDown).not.toHaveBeenCalled();

    fireEvent.keyDown(rotateHandle, { key: 'ArrowRight' });
    fireEvent.keyDown(rotateHandle, { key: 'ArrowLeft' });
    expect(onNudgeHeading).toHaveBeenNthCalledWith(1, 'photo-2', 1);
    expect(onNudgeHeading).toHaveBeenNthCalledWith(2, 'photo-2', -1);

    rerender(
      <svg viewBox="0 0 80 110">
        <SitePhotosLayer
          sitePhotos={INITIAL_SITE_BASE.sitePhotos}
          selectedPhotoId="photo-2"
          rotatingPhotoId="photo-2"
          onSelectPhoto={vi.fn()}
          onPinPointerDown={onPinPointerDown}
          onRotatePointerDown={onRotatePointerDown}
          onNudgeHeading={onNudgeHeading}
        />
      </svg>,
    );

    const activeRotateHandle = container.querySelector('[data-photo-rotate-handle="photo-2"]')!;
    expect(activeRotateHandle).toHaveAttribute('fill-opacity', '0.08');
    expect(activeRotateHandle).toHaveAttribute('stroke-opacity', '0.35');
    expect(activeRotateHandle).toHaveAttribute('data-dragging', 'true');
  });

  it('renders Property Survey underlay only when visible and enabled in Site Review', () => {
    const survey = {
      assetId: 'survey-1',
      fileName: 'plat.png',
      mimeType: 'image/png',
      sourceType: 'image' as const,
      pageCount: 1,
      selectedPage: 1,
      widthPx: 1600,
      heightPx: 2000,
      opacity: 0.72,
      visible: true,
    };

    const { container, rerender } = render(
      <svg viewBox="0 0 80 110">
        <GridAndSurveyLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          lotWidthFt={INITIAL_SITE_BASE.lotWidthFt}
          lotHeightFt={INITIAL_SITE_BASE.lotHeightFt}
          viewBox={{ x: -10, y: -10, width: 100, height: 130 }}
          units="imperial"
          propertySurvey={survey}
          surveyAssetUrl="blob:survey-1"
          showSurveyUnderlay={true}
        />
      </svg>,
    );

    const underlay = container.querySelector('[data-layer="property-survey-underlay"]');
    expect(underlay).toBeInTheDocument();
    expect(underlay).toHaveAttribute('href', 'blob:survey-1');
    expect(underlay).toHaveAttribute('opacity', '0.72');

    rerender(
      <svg viewBox="0 0 80 110">
        <GridAndSurveyLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          lotWidthFt={INITIAL_SITE_BASE.lotWidthFt}
          lotHeightFt={INITIAL_SITE_BASE.lotHeightFt}
          viewBox={{ x: -10, y: -10, width: 100, height: 130 }}
          units="imperial"
          propertySurvey={{ ...survey, visible: false }}
          surveyAssetUrl="blob:survey-1"
          showSurveyUnderlay={true}
        />
      </svg>,
    );
    expect(container.querySelector('[data-layer="property-survey-underlay"]')).not.toBeInTheDocument();
  });
});
