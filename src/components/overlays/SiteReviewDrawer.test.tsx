import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INITIAL_SITE_BASE } from '../../data/sampleSite';
import { getDefaultVisionSettings } from '../../services/appPrefs';
import type { SiteAssetStore, VisionTransport } from '../../services/siteIngestion';
import type { SiteBase } from '../../types/domain';
import { SiteReviewDrawer } from './SiteReviewDrawer';

function createMemoryAssetStore(initial: Record<string, Blob> = {}): SiteAssetStore {
  const blobs = new Map<string, Blob>(Object.entries(initial));
  return {
    async saveAsset(assetId, blob) {
      blobs.set(assetId, blob);
      return `memory://${assetId}`;
    },
    async loadAsset(assetId) {
      return blobs.get(assetId) ?? null;
    },
  };
}

describe('SiteReviewDrawer presentation shell', () => {
  it('delegates raster Property Survey upload, toggles underlay visibility, and adjusts opacity', async () => {
    const dispatch = vi.fn();
    const assetStore = createMemoryAssetStore();
    const saveSpy = vi.spyOn(assetStore, 'saveAsset');

    const { rerender } = render(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        dispatch={dispatch}
        selectedPhotoId={null}
        assetStore={assetStore}
        onSelectPhoto={vi.fn()}
        onDone={vi.fn()}
      />,
    );

    const surveyInput = screen.getByLabelText(/Upload Property Survey/i);
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'lot-plat.png', {
      type: 'image/png',
    });

    fireEvent.change(surveyInput, { target: { files: [pngFile] } });

    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1));

    const uploadedSurvey = dispatch.mock.calls[0]![0].survey;
    expect(uploadedSurvey.fileName).toBe('lot-plat.png');
    expect(uploadedSurvey.sourceType).toBe('image');
    expect(uploadedSurvey.visible).toBe(true);

    const siteWithSurvey: SiteBase = {
      ...INITIAL_SITE_BASE,
      propertySurvey: uploadedSurvey,
    };
    rerender(
      <SiteReviewDrawer
        site={siteWithSurvey}
        dispatch={dispatch}
        selectedPhotoId={null}
        assetStore={assetStore}
        onSelectPhoto={vi.fn()}
        onDone={vi.fn()}
      />,
    );

    const toggle = screen.getByLabelText(/Show Property Survey underlay/i);
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(dispatch).toHaveBeenCalledWith({
      type: 'UPDATE_PROPERTY_SURVEY',
      patch: { visible: false },
    });

    const opacitySlider = screen.getByLabelText(/Survey underlay opacity/i);
    fireEvent.change(opacitySlider, { target: { value: '0.45' } });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'UPDATE_PROPERTY_SURVEY',
      patch: { opacity: 0.45 },
    });

    const autoCropCheckbox = screen.getByLabelText(/Auto-crop to property lot/i);
    expect(autoCropCheckbox).toBeChecked();
    fireEvent.click(autoCropCheckbox);
    expect(autoCropCheckbox).not.toBeChecked();
  });

  it('shows PDF page picker for multi-page Property Surveys and surfaces missing-PDF error cleanly', async () => {
    const dispatch = vi.fn();
    const assetStore = createMemoryAssetStore();

    const siteWithPdf: SiteBase = {
      ...INITIAL_SITE_BASE,
      propertySurvey: {
        assetId: 'survey-p1',
        pdfAssetId: 'survey-pdf-raw',
        fileName: 'subdivision-plat.pdf',
        mimeType: 'image/png',
        sourceType: 'pdf',
        pageCount: 3,
        selectedPage: 1,
        widthPx: 2000,
        heightPx: 2600,
        opacity: 0.7,
        visible: true,
      },
    };

    render(
      <SiteReviewDrawer
        site={siteWithPdf}
        dispatch={dispatch}
        selectedPhotoId={null}
        assetStore={assetStore}
        onSelectPhoto={vi.fn()}
        onDone={vi.fn()}
      />,
    );

    const pageSelect = screen.getByLabelText(/Property Survey PDF page/i);
    expect(pageSelect).toHaveValue('1');
    fireEvent.change(pageSelect, { target: { value: '2' } });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Original PDF asset is unavailable/i,
    );
  });

  it('uploads Site Photos with graceful manual fallback when EXIF is absent and lets users select pins', async () => {
    const dispatch = vi.fn();
    const onSelectPhoto = vi.fn();
    const assetStore = createMemoryAssetStore();

    render(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        dispatch={dispatch}
        selectedPhotoId={null}
        assetStore={assetStore}
        onSelectPhoto={onSelectPhoto}
        onDone={vi.fn()}
      />,
    );

    const photoInput = screen.getByLabelText(/Upload Site Photos/i);
    const jpgFile = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'back-yard.jpg', {
      type: 'image/jpeg',
    });

    fireEvent.change(photoInput, { target: { files: [jpgFile] } });

    await waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1));
    const added = dispatch.mock.calls[0]![0].photos;
    expect(added).toHaveLength(1);
    expect(added[0]!.exifDetected).toBe(false);
    expect(added[0]!.assetId).toBeTruthy();
    expect(added[0]!.fileName).toBe('back-yard.jpg');

    fireEvent.click(screen.getByRole('button', { name: /Front Facade & Mature Maple/i }));
    expect(onSelectPhoto).toHaveBeenCalledWith('photo-1');
  });

  it('controls 2-point scale calibration, Compass North, and Property/Location/USDA Zone metadata', () => {
    const onToggleCalibrationRuler = vi.fn();
    const dispatch = vi.fn();

    const { rerender } = render(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        dispatch={dispatch}
        units="imperial"
        showCalibrationRuler={true}
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onToggleCalibrationRuler={onToggleCalibrationRuler}
        onDone={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /Apply Scale/i })).toBeDisabled();

    fireEvent.click(screen.getByLabelText(/Show 2-point calibration ruler/i));
    expect(onToggleCalibrationRuler).toHaveBeenCalledWith(false);

    fireEvent.change(screen.getByLabelText(/Known Survey Distance/i), {
      target: { value: '144' },
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'SET_KNOWN_DISTANCE',
      knownDistanceFt: 144,
    });

    rerender(
      <SiteReviewDrawer
        site={{
          ...INITIAL_SITE_BASE,
          calibration: { ...INITIAL_SITE_BASE.calibration, knownDistanceFt: 144 },
        }}
        dispatch={dispatch}
        units="imperial"
        showCalibrationRuler={true}
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onToggleCalibrationRuler={onToggleCalibrationRuler}
        onDone={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Apply Scale/i }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'APPLY_SCALE_CALIBRATION' });

    fireEvent.change(screen.getByLabelText(/Compass North Rotation/i), {
      target: { value: '42' },
    });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET_NORTH_ANGLE', northAngleDeg: 42 });

    fireEvent.change(screen.getByLabelText(/Property Name/i), {
      target: { value: '500 Elm Ave' },
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'UPDATE_SITE_META',
      patch: { propertyName: '500 Elm Ave' },
    });

    fireEvent.change(screen.getByLabelText(/Property Address/i), {
      target: { value: '500 Elm Ave, Charlotte, NC' },
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'UPDATE_SITE_META',
      patch: { address: '500 Elm Ave, Charlotte, NC' },
    });

    fireEvent.change(screen.getByLabelText(/Latitude/i), {
      target: { value: '44.98' },
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'UPDATE_SITE_META',
      patch: expect.objectContaining({
        latitude: 44.98,
        usdaZone: 5,
        usdaSubzone: 'b',
      }),
    });

    fireEvent.change(screen.getByLabelText(/USDA Subzone/i), {
      target: { value: 'b' },
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'UPDATE_SITE_META',
      patch: { usdaSubzone: 'b' },
    });
  });

  it('dispatches SiteExtractionPatch from SiteIngestion, toggles comparison mode, and surfaces error banners', async () => {
    const dispatch = vi.fn();
    const onOpenVisionSettings = vi.fn();
    const onExtractionApplied = vi.fn();
    const onChangeComparisonMode = vi.fn();
    const assetStore = createMemoryAssetStore({
      'survey-1': new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
    });

    const { rerender } = render(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        dispatch={dispatch}
        selectedPhotoId={null}
        assetStore={assetStore}
        onSelectPhoto={vi.fn()}
        onOpenVisionSettings={onOpenVisionSettings}
        onExtractionApplied={onExtractionApplied}
        surveyComparisonMode="overlay"
        onChangeComparisonMode={onChangeComparisonMode}
        onDone={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Configure Vision Provider/i }));
    expect(onOpenVisionSettings).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Extract Survey Geometry/i }));
    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'APPLY_VISION_EXTRACTION' }),
      ),
    );
    expect(onExtractionApplied).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Stripped/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Original Survey' }));
    expect(onChangeComparisonMode).toHaveBeenCalledWith('original-survey');

    fireEvent.click(screen.getByRole('button', { name: 'Extracted Site Base' }));
    expect(onChangeComparisonMode).toHaveBeenCalledWith('extracted-base');

    // Error from VisionTransport renders alert banner without dispatching
    const failingTransport: VisionTransport = {
      extract: vi.fn(async () => ({
        ok: false,
        status: 502,
        errorMessage: 'Local VLM server unreachable at http://127.0.0.1:8080/v1.',
      })),
    };
    rerender(
      <SiteReviewDrawer
        site={{
          ...INITIAL_SITE_BASE,
          propertySurvey: {
            assetId: 'survey-1',
            fileName: 'plat.png',
            mimeType: 'image/png',
            sourceType: 'image',
            pageCount: 1,
            selectedPage: 1,
            widthPx: 1000,
            heightPx: 1000,
            opacity: 0.7,
            visible: true,
          },
        }}
        visionSettings={{
          ...getDefaultVisionSettings(),
          mode: 'local-openai',
          localEndpointUrl: 'http://127.0.0.1:8080/v1',
          localModel: 'Qwen4-35B-A3B-GGUF',
        }}
        dispatch={dispatch}
        selectedPhotoId={null}
        assetStore={assetStore}
        visionTransport={failingTransport}
        onSelectPhoto={vi.fn()}
        onExtractionApplied={onExtractionApplied}
        onDone={vi.fn()}
      />,
    );

    dispatch.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /Extract Survey Geometry/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Local VLM server unreachable/i,
    );
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('displays persisted extraction scale/model metadata and runs Analyze Site Photos pass via SiteIngestion', async () => {
    const dispatch = vi.fn();
    const assetStore = createMemoryAssetStore();

    const { rerender } = render(
      <SiteReviewDrawer
        site={{
          ...INITIAL_SITE_BASE,
          sitePhotos: [],
          propertySurvey: {
            assetId: 's1',
            fileName: 'plat.pdf',
            mimeType: 'image/png',
            sourceType: 'pdf',
            pageCount: 1,
            selectedPage: 1,
            widthPx: 1836,
            heightPx: 2376,
            pdfRenderScale: 3,
            opacity: 0.68,
            visible: true,
            lastExtraction: {
              provider: 'gemini',
              model: 'gemini-3.5-flash-lite',
              method: 'extract',
              cadSnapped: true,
              scaleSource: '1" = 30\' (PDF)',
              extractedAt: '2026-12-18T00:00:00.000Z',
            },
          },
        }}
        visionSettings={{
          ...getDefaultVisionSettings(),
          mode: 'local-openai',
          localEndpointUrl: 'http://127.0.0.1:8080/v1',
          localModel: 'Qwen4-35B-A3B-GGUF',
        }}
        dispatch={dispatch}
        selectedPhotoId={null}
        assetStore={assetStore}
        onSelectPhoto={vi.fn()}
        onDone={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/Scale: 1" = 30' \(PDF\) · Model: gemini-3\.5-flash-lite · 2-pass \+ CAD/i),
    ).toBeInTheDocument();
    const refineCheckbox = screen.getByLabelText(
      /Refine alignment \(extra pass\)/i,
    ) as HTMLInputElement;
    expect(refineCheckbox).toBeChecked();
    expect(screen.getByRole('button', { name: /Analyze Site Photos/i })).toBeDisabled();

    rerender(
      <SiteReviewDrawer
        site={{
          ...INITIAL_SITE_BASE,
          propertySurvey: {
            assetId: 's1',
            fileName: 'plat.pdf',
            mimeType: 'image/png',
            sourceType: 'pdf',
            pageCount: 1,
            selectedPage: 1,
            widthPx: 1836,
            heightPx: 2376,
            pdfRenderScale: 3,
            opacity: 0.68,
            visible: true,
          },
        }}
        visionSettings={{
          ...getDefaultVisionSettings(),
          mode: 'byok',
          byokProvider: 'gemini',
        }}
        dispatch={dispatch}
        selectedPhotoId={null}
        assetStore={assetStore}
        onSelectPhoto={vi.fn()}
        onDone={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText(/Refine alignment \(extra pass\)/i)).not.toBeInTheDocument();

    rerender(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        dispatch={dispatch}
        selectedPhotoId={null}
        assetStore={assetStore}
        onSelectPhoto={vi.fn()}
        onDone={vi.fn()}
      />,
    );

    const analyzeBtn = screen.getByRole('button', { name: /Analyze Site Photos/i });
    expect(analyzeBtn).toBeEnabled();
    fireEvent.click(analyzeBtn);

    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'APPLY_SITE_PHOTO_ANALYSIS' }),
      ),
    );
    expect(screen.getByText(/Existing Features/i)).toBeInTheDocument();
  });

  it('spreads multi-upload Site Photos, shows clamped GPS hint, batch-deletes photos, and clears Site Base with confirmation', async () => {
    const dispatch = vi.fn();
    const onClearSiteBase = vi.fn();
    const assetStore = createMemoryAssetStore();

    const { rerender } = render(
      <SiteReviewDrawer
        site={{
          ...INITIAL_SITE_BASE,
          sitePhotos: [
            { ...INITIAL_SITE_BASE.sitePhotos[0]!, exifClamped: true },
            INITIAL_SITE_BASE.sitePhotos[1]!,
          ],
        }}
        dispatch={dispatch}
        selectedPhotoId={null}
        assetStore={assetStore}
        onSelectPhoto={vi.fn()}
        onClearSiteBase={onClearSiteBase}
        onDone={vi.fn()}
      />,
    );

    expect(screen.getByText(/GPS off-site \(clamped\)/i)).toBeInTheDocument();

    const photoInput = screen.getByLabelText(/Upload Site Photos/i);
    const f1 = new File([new Uint8Array([0xff, 0xd8])], 'north.jpg', { type: 'image/jpeg' });
    const f2 = new File([new Uint8Array([0xff, 0xd8])], 'south.jpg', { type: 'image/jpeg' });
    fireEvent.change(photoInput, { target: { files: [f1, f2] } });

    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'ADD_SITE_PHOTOS' }),
      ),
    );
    const added = dispatch.mock.calls[0]![0].photos;
    expect(added).toHaveLength(2);
    expect(
      Math.hypot(
        added[0]!.position.x - added[1]!.position.x,
        added[0]!.position.y - added[1]!.position.y,
      ),
    ).toBeGreaterThanOrEqual(4);

    fireEvent.click(screen.getByRole('button', { name: /^Select$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Select all/i }));
    fireEvent.click(screen.getByRole('button', { name: /Delete selected \(2\)/i }));
    expect(
      screen.getByRole('alertdialog', { name: /Confirm delete selected Site Photos/i }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Delete 2 Photos/i }));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'DELETE_SITE_PHOTOS',
      photoIds: ['photo-1', 'photo-2'],
    });

    rerender(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        dispatch={dispatch}
        selectedPhotoId={null}
        assetStore={assetStore}
        onSelectPhoto={vi.fn()}
        onClearSiteBase={onClearSiteBase}
        onDone={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Clear Site Base/i }));
    expect(
      screen.getByRole('alertdialog', { name: /Confirm clear Site Base/i }),
    ).toBeInTheDocument();
    expect(onClearSiteBase).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Confirm Clear Site Base/i }));
    expect(onClearSiteBase).toHaveBeenCalledTimes(1);
  });
});
