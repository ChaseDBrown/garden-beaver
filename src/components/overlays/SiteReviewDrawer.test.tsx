import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INITIAL_SITE_BASE } from '../../data/sampleSite';
import { getDefaultVisionSettings } from '../../services/visionExtraction';
import type { SiteBase } from '../../types/domain';
import { SiteReviewDrawer } from './SiteReviewDrawer';

describe('SiteReviewDrawer Property Survey & Site Photo uploads', () => {
  it('uploads a raster Property Survey, toggles underlay visibility, and adjusts opacity', async () => {
    const onSetSurvey = vi.fn();
    const onUpdateSurvey = vi.fn();
    const onRegisterAssetBlob = vi.fn(async () => 'blob:survey-1');

    const { rerender } = render(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onSetSurvey={onSetSurvey}
        onUpdateSurvey={onUpdateSurvey}
        onAddPhotos={vi.fn()}
        onRegisterAssetBlob={onRegisterAssetBlob}
        onDone={vi.fn()}
      />,
    );

    const surveyInput = screen.getByLabelText(/Upload Property Survey/i);
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'lot-plat.png', {
      type: 'image/png',
    });

    fireEvent.change(surveyInput, { target: { files: [pngFile] } });

    await waitFor(() => expect(onRegisterAssetBlob).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onSetSurvey).toHaveBeenCalledTimes(1));

    const uploadedSurvey = onSetSurvey.mock.calls[0]![0];
    expect(uploadedSurvey.fileName).toBe('lot-plat.png');
    expect(uploadedSurvey.sourceType).toBe('image');
    expect(uploadedSurvey.visible).toBe(true);

    // Re-render with uploaded survey attached to SiteBase
    const siteWithSurvey: SiteBase = {
      ...INITIAL_SITE_BASE,
      propertySurvey: uploadedSurvey,
    };
    rerender(
      <SiteReviewDrawer
        site={siteWithSurvey}
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onSetSurvey={onSetSurvey}
        onUpdateSurvey={onUpdateSurvey}
        onAddPhotos={vi.fn()}
        onRegisterAssetBlob={onRegisterAssetBlob}
        onDone={vi.fn()}
      />,
    );

    const toggle = screen.getByLabelText(/Show Property Survey underlay/i);
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(onUpdateSurvey).toHaveBeenCalledWith({ visible: false });

    const opacitySlider = screen.getByLabelText(/Survey underlay opacity/i);
    fireEvent.change(opacitySlider, { target: { value: '0.45' } });
    expect(onUpdateSurvey).toHaveBeenCalledWith({ opacity: 0.45 });

    const autoCropCheckbox = screen.getByLabelText(/Auto-crop to property lot/i);
    expect(autoCropCheckbox).toBeChecked();
    fireEvent.click(autoCropCheckbox);
    expect(autoCropCheckbox).not.toBeChecked();
  });

  it('shows PDF page picker for multi-page Property Surveys and switches pages', async () => {
    const onUpdateSurvey = vi.fn();
    const onRegisterAssetBlob = vi.fn(async () => 'blob:pdf-page-2');
    const onRenderPdfPage = vi.fn(async (_pdfAssetId: string, pageNumber: number) => ({
      blob: new Blob(['page-png'], { type: 'image/png' }),
      mimeType: 'image/png' as const,
      pageCount: 3,
      pageNumber,
      widthPx: 2000,
      heightPx: 2600,
      renderScale: 2,
    }));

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
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onSetSurvey={vi.fn()}
        onUpdateSurvey={onUpdateSurvey}
        onAddPhotos={vi.fn()}
        onRegisterAssetBlob={onRegisterAssetBlob}
        onRenderPdfPage={onRenderPdfPage}
        onDone={vi.fn()}
      />,
    );

    const pageSelect = screen.getByLabelText(/Property Survey PDF page/i);
    expect(pageSelect).toHaveValue('1');
    fireEvent.change(pageSelect, { target: { value: '2' } });

    await waitFor(() => expect(onRenderPdfPage).toHaveBeenCalledWith('survey-pdf-raw', 2));
    await waitFor(() => expect(onUpdateSurvey).toHaveBeenCalled());
    expect(onUpdateSurvey.mock.calls[0]![0]).toMatchObject({
      selectedPage: 2,
      pageCount: 3,
    });
  });

  it('uploads Site Photos with graceful manual fallback when EXIF is absent and lets users select pins', async () => {
    const onAddPhotos = vi.fn();
    const onSelectPhoto = vi.fn();
    const onRegisterAssetBlob = vi.fn(async () => 'blob:photo-1');

    render(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        selectedPhotoId={null}
        onSelectPhoto={onSelectPhoto}
        onSetSurvey={vi.fn()}
        onUpdateSurvey={vi.fn()}
        onAddPhotos={onAddPhotos}
        onRegisterAssetBlob={onRegisterAssetBlob}
        onDone={vi.fn()}
      />,
    );

    const photoInput = screen.getByLabelText(/Upload Site Photos/i);
    const jpgFile = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'back-yard.jpg', {
      type: 'image/jpeg',
    });

    fireEvent.change(photoInput, { target: { files: [jpgFile] } });

    await waitFor(() => expect(onAddPhotos).toHaveBeenCalledTimes(1));
    const added = onAddPhotos.mock.calls[0]![0];
    expect(added).toHaveLength(1);
    expect(added[0]!.exifDetected).toBe(false);
    expect(added[0]!.assetId).toBeTruthy();
    expect(added[0]!.fileName).toBe('back-yard.jpg');

    // Clicking an existing Site Photo in the drawer list selects it
    fireEvent.click(screen.getByRole('button', { name: /Front Facade & Mature Maple/i }));
    expect(onSelectPhoto).toHaveBeenCalledWith('photo-1');
  });

  it('controls 2-point scale calibration, Compass North, and Property/Location/USDA Zone metadata', () => {
    const onToggleCalibrationRuler = vi.fn();
    const onChangeKnownDistance = vi.fn();
    const onApplyScaleCalibration = vi.fn();
    const onSetNorthAngle = vi.fn();
    const onUpdateSiteMeta = vi.fn();

    const { rerender } = render(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        units="imperial"
        showCalibrationRuler={true}
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onSetSurvey={vi.fn()}
        onUpdateSurvey={vi.fn()}
        onAddPhotos={vi.fn()}
        onRegisterAssetBlob={vi.fn()}
        onToggleCalibrationRuler={onToggleCalibrationRuler}
        onChangeKnownDistance={onChangeKnownDistance}
        onApplyScaleCalibration={onApplyScaleCalibration}
        onSetNorthAngle={onSetNorthAngle}
        onUpdateSiteMeta={onUpdateSiteMeta}
        onDone={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /Apply Scale/i })).toBeDisabled();

    fireEvent.click(screen.getByLabelText(/Show 2-point calibration ruler/i));
    expect(onToggleCalibrationRuler).toHaveBeenCalledWith(false);

    fireEvent.change(screen.getByLabelText(/Known Survey Distance/i), {
      target: { value: '144' },
    });
    expect(onChangeKnownDistance).toHaveBeenCalledWith(144);

    rerender(
      <SiteReviewDrawer
        site={{
          ...INITIAL_SITE_BASE,
          calibration: { ...INITIAL_SITE_BASE.calibration, knownDistanceFt: 144 },
        }}
        units="imperial"
        showCalibrationRuler={true}
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onSetSurvey={vi.fn()}
        onUpdateSurvey={vi.fn()}
        onAddPhotos={vi.fn()}
        onRegisterAssetBlob={vi.fn()}
        onToggleCalibrationRuler={onToggleCalibrationRuler}
        onChangeKnownDistance={onChangeKnownDistance}
        onApplyScaleCalibration={onApplyScaleCalibration}
        onSetNorthAngle={onSetNorthAngle}
        onUpdateSiteMeta={onUpdateSiteMeta}
        onDone={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Apply Scale/i }));
    expect(onApplyScaleCalibration).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText(/Compass North Rotation/i), {
      target: { value: '42' },
    });
    expect(onSetNorthAngle).toHaveBeenCalledWith(42);

    fireEvent.change(screen.getByLabelText(/Property Name/i), {
      target: { value: '500 Elm Ave' },
    });
    expect(onUpdateSiteMeta).toHaveBeenCalledWith({ propertyName: '500 Elm Ave' });

    fireEvent.change(screen.getByLabelText(/Property Address/i), {
      target: { value: '500 Elm Ave, Charlotte, NC' },
    });
    expect(onUpdateSiteMeta).toHaveBeenCalledWith({
      address: '500 Elm Ave, Charlotte, NC',
    });

    // Updating latitude auto-derives USDA zone & subzone alongside latitude
    fireEvent.change(screen.getByLabelText(/Latitude/i), {
      target: { value: '44.98' },
    });
    expect(onUpdateSiteMeta).toHaveBeenCalledWith(
      expect.objectContaining({
        latitude: 44.98,
        usdaZone: 5,
        usdaSubzone: 'b',
      }),
    );

    fireEvent.change(screen.getByLabelText(/USDA Subzone/i), {
      target: { value: 'b' },
    });
    expect(onUpdateSiteMeta).toHaveBeenCalledWith({ usdaSubzone: 'b' });
  });

  it('runs vision extraction, toggles before/after comparison, and surfaces partial/error banners gracefully', async () => {
    const onOpenVisionSettings = vi.fn();
    const onApplyExtraction = vi.fn();
    const onChangeComparisonMode = vi.fn();

    const runExtractionSuccess = vi.fn(async () => ({
      status: 'ok' as const,
      data: {
        lotWidthFt: 80,
        lotHeightFt: 110,
        northAngleDeg: 18,
        lotBoundary: [
          { x: 4, y: 4 },
          { x: 76, y: 4 },
          { x: 76, y: 106 },
          { x: 4, y: 106 },
        ],
        obstacles: [
          {
            name: 'Extracted House',
            kind: 'house' as const,
            points: [
              { x: 18, y: 34 },
              { x: 56, y: 34 },
              { x: 56, y: 66 },
              { x: 18, y: 66 },
            ],
            heightFt: 24,
          },
        ],
        existingFeatures: [],
        slopeZones: [],
        strippedClutter: ['Utility Easement', 'Surveyor Stamp'],
      },
      warnings: [],
    }));

    const { rerender } = render(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onSetSurvey={vi.fn()}
        onUpdateSurvey={vi.fn()}
        onAddPhotos={vi.fn()}
        onRegisterAssetBlob={vi.fn()}
        onOpenVisionSettings={onOpenVisionSettings}
        onApplyExtraction={onApplyExtraction}
        surveyComparisonMode="overlay"
        onChangeComparisonMode={onChangeComparisonMode}
        runExtraction={runExtractionSuccess}
        onDone={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Configure Vision Provider/i }));
    expect(onOpenVisionSettings).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Extract Survey Geometry/i }));
    await waitFor(() => expect(onApplyExtraction).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/Stripped 2 survey clutter items/i)).toBeInTheDocument();

    // Before/after comparison toggle
    fireEvent.click(screen.getByRole('button', { name: 'Original Survey' }));
    expect(onChangeComparisonMode).toHaveBeenCalledWith('original-survey');

    fireEvent.click(screen.getByRole('button', { name: 'Extracted Site Base' }));
    expect(onChangeComparisonMode).toHaveBeenCalledWith('extracted-base');

    // Partial output still applies valid items and displays a warning banner
    const runExtractionPartial = vi.fn(async () => ({
      status: 'partial' as const,
      data: { address: '55 Oak St' },
      warnings: ['Skipped obstacles[0] (polygon needs >= 3 points)'],
    }));
    rerender(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onSetSurvey={vi.fn()}
        onUpdateSurvey={vi.fn()}
        onAddPhotos={vi.fn()}
        onRegisterAssetBlob={vi.fn()}
        onApplyExtraction={onApplyExtraction}
        runExtraction={runExtractionPartial}
        onDone={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Extract Survey Geometry/i }));
    await waitFor(() => expect(onApplyExtraction).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/Partial extraction applied/i)).toBeInTheDocument();

    // Unreachable/error output does not apply or crash, and renders an alert banner
    const runExtractionError = vi.fn(async () => ({
      status: 'error' as const,
      errorCode: 'PROXY_ERROR' as const,
      message: 'Local VLM server unreachable at http://127.0.0.1:8080/v1.',
      warnings: [],
    }));
    rerender(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onSetSurvey={vi.fn()}
        onUpdateSurvey={vi.fn()}
        onAddPhotos={vi.fn()}
        onRegisterAssetBlob={vi.fn()}
        onApplyExtraction={onApplyExtraction}
        runExtraction={runExtractionError}
        onDone={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Extract Survey Geometry/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Local VLM server unreachable/i,
    );
    expect(onApplyExtraction).toHaveBeenCalledTimes(2);
  });

  it('displays persisted extraction scale/model metadata and runs Analyze Site Photos pass separately', async () => {
    const onApplyPhotoAnalysis = vi.fn();
    const runPhotoAnalysis = vi.fn(async () => ({
      status: 'ok' as const,
      data: {
        heightUpdates: [{ obstacleId: 'obs-1', heightFt: 26 }],
        newObstacles: [],
        newExistingFeatures: [],
        newSlopeZones: [],
      },
      warnings: [],
      model: 'gemini-3.5-flash-lite',
    }));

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
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onSetSurvey={vi.fn()}
        onUpdateSurvey={vi.fn()}
        onAddPhotos={vi.fn()}
        onRegisterAssetBlob={vi.fn()}
        onApplyPhotoAnalysis={onApplyPhotoAnalysis}
        runPhotoAnalysis={runPhotoAnalysis}
        onDone={vi.fn()}
      />,
    );

    expect(screen.getByText(/Scale: 1" = 30' \(PDF\) · Model: gemini-3\.5-flash-lite · 2-pass \+ CAD/i)).toBeInTheDocument();
    const refineCheckbox = screen.getByLabelText(/Refine alignment \(extra pass\)/i) as HTMLInputElement;
    expect(refineCheckbox).toBeChecked();
    expect(screen.getByRole('button', { name: /Analyze Site Photos/i })).toBeDisabled();

    // Refine checkbox is hidden when using cloud BYOK or offline-fixture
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
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onSetSurvey={vi.fn()}
        onUpdateSurvey={vi.fn()}
        onAddPhotos={vi.fn()}
        onRegisterAssetBlob={vi.fn()}
        onApplyPhotoAnalysis={onApplyPhotoAnalysis}
        runPhotoAnalysis={runPhotoAnalysis}
        onDone={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText(/Refine alignment \(extra pass\)/i)).not.toBeInTheDocument();

    rerender(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onSetSurvey={vi.fn()}
        onUpdateSurvey={vi.fn()}
        onAddPhotos={vi.fn()}
        onRegisterAssetBlob={vi.fn()}
        onApplyPhotoAnalysis={onApplyPhotoAnalysis}
        runPhotoAnalysis={runPhotoAnalysis}
        onDone={vi.fn()}
      />,
    );

    const analyzeBtn = screen.getByRole('button', { name: /Analyze Site Photos/i });
    expect(analyzeBtn).toBeEnabled();
    fireEvent.click(analyzeBtn);

    await waitFor(() => expect(onApplyPhotoAnalysis).toHaveBeenCalledTimes(1));
    expect(runPhotoAnalysis).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/refined 1 Obstacle heights/i)).toBeInTheDocument();
  });

  it('spreads multi-upload Site Photos, shows clamped GPS hint, batch-deletes photos, and clears Site Base with confirmation', async () => {
    const onAddPhotos = vi.fn();
    const onDeletePhotos = vi.fn();
    const onClearSiteBase = vi.fn();
    const onRegisterAssetBlob = vi.fn(async () => 'blob:photo');

    const { rerender } = render(
      <SiteReviewDrawer
        site={{
          ...INITIAL_SITE_BASE,
          sitePhotos: [
            { ...INITIAL_SITE_BASE.sitePhotos[0]!, exifClamped: true },
            INITIAL_SITE_BASE.sitePhotos[1]!,
          ],
        }}
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onSetSurvey={vi.fn()}
        onUpdateSurvey={vi.fn()}
        onAddPhotos={onAddPhotos}
        onDeletePhotos={onDeletePhotos}
        onClearSiteBase={onClearSiteBase}
        onRegisterAssetBlob={onRegisterAssetBlob}
        onDone={vi.fn()}
      />,
    );

    expect(screen.getByText(/GPS off-site \(clamped\)/i)).toBeInTheDocument();

    // Multi-file upload produces distinct non-overlapping positions
    const photoInput = screen.getByLabelText(/Upload Site Photos/i);
    const f1 = new File([new Uint8Array([0xff, 0xd8])], 'north.jpg', { type: 'image/jpeg' });
    const f2 = new File([new Uint8Array([0xff, 0xd8])], 'south.jpg', { type: 'image/jpeg' });
    fireEvent.change(photoInput, { target: { files: [f1, f2] } });

    await waitFor(() => expect(onAddPhotos).toHaveBeenCalledTimes(1));
    const added = onAddPhotos.mock.calls[0]![0];
    expect(added).toHaveLength(2);
    expect(
      Math.hypot(added[0]!.position.x - added[1]!.position.x, added[0]!.position.y - added[1]!.position.y),
    ).toBeGreaterThanOrEqual(4);

    // Batch selection and deletion with inline confirmation
    fireEvent.click(screen.getByRole('button', { name: /^Select$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Select all/i }));
    fireEvent.click(screen.getByRole('button', { name: /Delete selected \(2\)/i }));
    expect(
      screen.getByRole('alertdialog', { name: /Confirm delete selected Site Photos/i }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Delete 2 Photos/i }));
    expect(onDeletePhotos).toHaveBeenCalledWith(['photo-1', 'photo-2']);

    // Clear Site Base requires inline confirmation
    rerender(
      <SiteReviewDrawer
        site={INITIAL_SITE_BASE}
        selectedPhotoId={null}
        onSelectPhoto={vi.fn()}
        onSetSurvey={vi.fn()}
        onUpdateSurvey={vi.fn()}
        onAddPhotos={onAddPhotos}
        onDeletePhotos={onDeletePhotos}
        onClearSiteBase={onClearSiteBase}
        onRegisterAssetBlob={onRegisterAssetBlob}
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
