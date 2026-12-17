import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SitePhoto } from '../../types/domain';
import { SitePhotoInspector } from './SitePhotoInspector';

describe('SitePhotoInspector preview popup', () => {
  const samplePhoto: SitePhoto = {
    id: 'photo-up-1',
    title: 'Front Maple Canopy',
    position: { x: 26, y: 92 },
    headingDeg: 345,
    fovDeg: 58,
    exifDetected: true,
    capturedNote: 'Afternoon shade reaches porch steps',
    extractedInsights: ['Mature Red Maple (~34 ft) casts dappled afternoon canopy'],
    assetId: 'asset-photo-up-1',
    exifLatitude: 35.7801,
    exifLongitude: -78.6402,
  };

  it('displays uploaded photograph, facing direction, EXIF status, and editable site notes', () => {
    const onUpdatePhoto = vi.fn();
    const onDeletePhoto = vi.fn();
    const onClose = vi.fn();

    const { container } = render(
      <SitePhotoInspector
        photo={samplePhoto}
        photoIndex={0}
        photoUrl="blob:fake-photo-url"
        northAngleDeg={18}
        onUpdatePhoto={onUpdatePhoto}
        onDeletePhoto={onDeletePhoto}
        onClose={onClose}
      />,
    );

    expect(container.querySelector('[data-hud="inspector-popup"]')).toBeInTheDocument();

    const img = screen.getByRole('img', { name: /Front Maple Canopy/i });
    expect(img).toHaveAttribute('src', 'blob:fake-photo-url');

    expect(screen.getByText(/EXIF GPS & Compass/i)).toBeInTheDocument();
    expect(screen.getByText(/345°/)).toBeInTheDocument();

    const notesInput = screen.getByLabelText(/Site notes/i);
    expect(notesInput).toHaveValue('Afternoon shade reaches porch steps');
    fireEvent.change(notesInput, { target: { value: 'Dappled shade 2–5 PM' } });
    expect(onUpdatePhoto).toHaveBeenCalledWith('photo-up-1', {
      capturedNote: 'Dappled shade 2–5 PM',
    });

    const headingSlider = screen.getByLabelText(/Facing direction/i);
    fireEvent.change(headingSlider, { target: { value: '120' } });
    expect(onUpdatePhoto).toHaveBeenCalledWith('photo-up-1', { headingDeg: 120 });

    fireEvent.click(screen.getByRole('button', { name: /Remove Site Photo/i }));
    expect(onDeletePhoto).toHaveBeenCalledWith('photo-up-1');
  });

  it('renders a clear manual-placement EXIF badge and fallback preview when EXIF and photoUrl are absent', () => {
    const manualPhoto: SitePhoto = {
      id: 'photo-manual',
      title: 'West Fence Shade',
      position: { x: 14, y: 69 },
      headingDeg: 90,
      fovDeg: 54,
      exifDetected: false,
      capturedNote: 'Manually pinned',
      extractedInsights: [],
    };

    render(
      <SitePhotoInspector
        photo={manualPhoto}
        photoIndex={2}
        photoUrl={undefined}
        northAngleDeg={0}
        onUpdatePhoto={vi.fn()}
        onDeletePhoto={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText(/Manual Placement \(No EXIF\)/i)).toBeInTheDocument();
    expect(screen.getByText(/90°/)).toBeInTheDocument();
    expect(screen.getByText(/Sample Site Photo/i)).toBeInTheDocument();
  });

  it('toggles Move Pin placement mode from the inspector footer', () => {
    const onTogglePlacePin = vi.fn();
    render(
      <SitePhotoInspector
        photo={samplePhoto}
        photoIndex={0}
        photoUrl="blob:fake-photo-url"
        northAngleDeg={0}
        isPlacingPin={false}
        onTogglePlacePin={onTogglePlacePin}
        onUpdatePhoto={vi.fn()}
        onDeletePhoto={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const moveBtn = screen.getByRole('button', { name: /Move Pin/i });
    expect(moveBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(moveBtn);
    expect(onTogglePlacePin).toHaveBeenCalledTimes(1);
  });
});
