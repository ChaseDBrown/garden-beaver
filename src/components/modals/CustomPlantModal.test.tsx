import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDefaultVisionSettings, type VisionSettings } from '../../services/appPrefs';
import { CustomPlantModal } from './CustomPlantModal';

describe('CustomPlantModal', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('opens a native <dialog> with closedby="any", accessible heading, and no redundant ARIA role', () => {
    const onClose = vi.fn();
    const onSave = vi.fn();

    const { container } = render(
      <CustomPlantModal isOpen={true} onClose={onClose} onSave={onSave} />,
    );

    const dialog = container.querySelector('dialog') as HTMLDialogElement;
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('closedby', 'any');
    expect(dialog).toHaveAttribute('aria-labelledby');
    expect(dialog).not.toHaveAttribute('role');
    expect(dialog).not.toHaveAttribute('aria-modal');
    expect(dialog.hasAttribute('open')).toBe(true);

    // Visible Close button
    fireEvent.click(screen.getByRole('button', { name: /Close custom plant dialog/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('auto-fills horticultural specs via lookup and saves a custom PlantSpecies', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 404 }));
    const onClose = vi.fn();
    const onSave = vi.fn();

    render(<CustomPlantModal isOpen={true} onClose={onClose} onSave={onSave} />);

    const nameInput = screen.getByLabelText(/Common Name/i);
    fireEvent.change(nameInput, { target: { value: 'Maidenhair Fern' } });

    fireEvent.click(screen.getByRole('button', { name: /Auto-Fill Specs/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/3-Letter Code/i)).toHaveValue('MFE');
    });
    expect(screen.getByLabelText(/Vertical Stratum/i)).toHaveValue('Perennial');

    fireEvent.change(screen.getByLabelText(/Botanical Name/i), {
      target: { value: 'Adiantum pedatum' },
    });
    fireEvent.change(screen.getByLabelText(/Mature Width/i), {
      target: { value: '2.5' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Save Plant Species/i }));

    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0]![0];
    expect(saved.commonName).toBe('Maidenhair Fern');
    expect(saved.botanicalName).toBe('Adiantum pedatum');
    expect(saved.code).toBe('MFE');
    expect(saved.isCustom).toBe(true);
    expect(saved.matureWidthFt).toBe(2.5);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('supports pointerdown + pointerup outside light-dismiss fallback without closing on inside-to-outside drag', () => {
    const onClose = vi.fn();
    const onSave = vi.fn();

    const { container } = render(
      <CustomPlantModal isOpen={true} onClose={onClose} onSave={onSave} />,
    );
    const dialog = container.querySelector('dialog') as HTMLDialogElement;
    dialog.getBoundingClientRect = () =>
      ({
        left: 100,
        top: 100,
        right: 500,
        bottom: 500,
        width: 400,
        height: 400,
        x: 100,
        y: 100,
        toJSON: () => ({}),
      }) as DOMRect;

    // Dragging from inside to outside must NOT dismiss
    fireEvent.pointerDown(dialog, { clientX: 250, clientY: 250 });
    fireEvent.pointerUp(dialog, { clientX: 20, clientY: 20 });
    expect(onClose).not.toHaveBeenCalled();

    // Clicking (press + release) outside dismisses
    fireEvent.pointerDown(dialog, { clientX: 20, clientY: 20 });
    fireEvent.pointerUp(dialog, { clientX: 20, clientY: 20 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('forwards visionSettings through /api/vision/plant-lookup and displays warning on proxy error', async () => {
    const localSettings: VisionSettings = {
      ...getDefaultVisionSettings(),
      mode: 'local-openai',
      localEndpointUrl: 'http://127.0.0.1:8080/v1',
      localModel: 'Qwen4-35B-A3B-GGUF',
    };

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            provider: 'local-openai',
            model: 'Qwen4-35B-A3B-GGUF',
            rawText: JSON.stringify({
              commonName: 'Native Pawpaw',
              botanicalName: 'Asimina triloba',
              code: 'PAW',
              stratum: 'Tree',
              foliage: 'Deciduous',
              matureWidthFt: 18,
              yearOneWidthFt: 4,
              matureHeightFt: 24,
              sunMinHours: 3,
              sunMaxHours: 7,
              zoneMin: 5,
              zoneMax: 9,
              moisture: ['Medium', 'Wet'],
            }),
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: false, error: { message: 'VLM timeout' } }),
          { status: 504, headers: { 'content-type': 'application/json' } },
        ),
      );

    render(
      <CustomPlantModal
        isOpen={true}
        visionSettings={localSettings}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Common Name/i), {
      target: { value: 'Native Pawpaw' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Auto-Fill Specs/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/3-Letter Code/i)).toHaveValue('PAW');
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/vision/plant-lookup',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(screen.getByLabelText(/Botanical Name/i)).toHaveValue('Asimina triloba');

    // Second click triggers non-OK warning
    fireEvent.click(screen.getByRole('button', { name: /Auto-Fill Specs/i }));
    await waitFor(() => {
      expect(screen.getByText(/VLM timeout/i)).toBeInTheDocument();
    });
  });

  it('shows Wikipedia & Wikidata attribution banner when matched via public botanical API', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('https://en.wikipedia.org/w/api.php') && url.includes('list=search')) {
        return new Response(
          JSON.stringify({
            query: {
              search: [
                {
                  title: 'Zzyzxia fernalis',
                  snippet: 'Zzyzxia fernalis is a shade-loving perennial plant.',
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.startsWith('https://en.wikipedia.org/w/api.php') && url.includes('prop=extracts')) {
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '1': {
                  title: 'Zzyzxia fernalis',
                  extract: 'Zzyzxia fernalis is a shade-loving perennial growing 2 ft tall.',
                  pageprops: { wikibase_item: 'Q999999' },
                },
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.startsWith('https://www.wikidata.org/w/api.php')) {
        return new Response(
          JSON.stringify({
            entities: {
              Q999999: {
                claims: {
                  P225: [{ mainsnak: { datavalue: { value: 'Zzyzxia fernalis' } } }],
                },
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    render(<CustomPlantModal isOpen={true} onClose={vi.fn()} onSave={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Common Name/i), {
      target: { value: 'Zzyzx Fern' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Auto-Fill Specs/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Matched via Wikipedia & Wikidata — review sun\/spread\./i),
      ).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/Botanical Name/i)).toHaveValue('Zzyzxia fernalis');
  });

  it('pre-populates all fields in edit mode, preserves id, and shows placement count notice', () => {
    const existing = {
      id: 'custom-test-1',
      code: 'TBE',
      commonName: 'Test Berry',
      botanicalName: 'Rubus testus',
      stratum: 'Shrub' as const,
      foliage: 'Evergreen' as const,
      matureWidthFt: 6,
      yearOneWidthFt: 2.5,
      matureHeightFt: 5,
      sunMinHours: 3,
      sunMaxHours: 7,
      zoneMin: 5,
      zoneMax: 8,
      moisture: ['Dry', 'Medium'] as ('Dry' | 'Medium' | 'Wet')[],
      bloomSeason: 'Spring',
      bloomColor: '#AABBCC',
      foliageColor: '#224422',
      isCustom: true,
      notes: 'Original notes',
    };
    const onClose = vi.fn();
    const onSave = vi.fn();

    render(
      <CustomPlantModal
        isOpen={true}
        initialSpecies={existing}
        placementCount={3}
        isCodeTaken={(code) => code === 'RBD'}
        onClose={onClose}
        onSave={onSave}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Edit Custom Plant Species' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Common Name/i)).toHaveValue('Test Berry');
    expect(screen.getByLabelText(/Botanical Name/i)).toHaveValue('Rubus testus');
    expect(screen.getByLabelText(/3-Letter Code/i)).toHaveValue('TBE');
    expect(screen.getByLabelText(/Vertical Stratum/i)).toHaveValue('Shrub');
    expect(screen.getByLabelText(/^Foliage$/i)).toHaveValue('Evergreen');
    expect(screen.getByLabelText(/Mature Width/i)).toHaveValue(6);
    expect(screen.getByLabelText(/Year 1 Width/i)).toHaveValue(2.5);
    expect(screen.getByLabelText(/Mature Height/i)).toHaveValue(5);
    expect(screen.getByLabelText(/Sun Min/i)).toHaveValue(3);
    expect(screen.getByLabelText(/Sun Max/i)).toHaveValue(7);
    expect(screen.getByLabelText(/Zone Min/i)).toHaveValue(5);
    expect(screen.getByLabelText(/Zone Max/i)).toHaveValue(8);
    expect(screen.getByLabelText(/Bloom Season/i)).toHaveValue('Spring');
    expect(screen.getByLabelText(/Horticultural Notes/i)).toHaveValue('Original notes');
    expect(
      screen.getByText(/Editing this Plant Species updates 3 existing Plant Placements/i),
    ).toBeInTheDocument();

    // Duplicate code is rejected
    fireEvent.change(screen.getByLabelText(/3-Letter Code/i), { target: { value: 'RBD' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(screen.getByText(/Code "RBD" is already used/i)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    // Valid edit saves with original id
    fireEvent.change(screen.getByLabelText(/3-Letter Code/i), { target: { value: 'TBR' } });
    fireEvent.change(screen.getByLabelText(/Common Name/i), {
      target: { value: 'Updated Berry' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0]![0];
    expect(saved.id).toBe('custom-test-1');
    expect(saved.code).toBe('TBR');
    expect(saved.commonName).toBe('Updated Berry');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('allows clearing numeric inputs without snapping to 0 and preserves sunMinHours=0 on save', () => {
    const onSave = vi.fn();
    render(<CustomPlantModal isOpen={true} onClose={vi.fn()} onSave={onSave} />);

    const matureWidth = screen.getByLabelText(/Mature Width/i) as HTMLInputElement;
    fireEvent.change(matureWidth, { target: { value: '' } });
    expect(matureWidth.value).toBe('');

    fireEvent.change(matureWidth, { target: { value: '7.5' } });
    expect(matureWidth.value).toBe('7.5');

    const sunMin = screen.getByLabelText(/Sun Min/i) as HTMLInputElement;
    fireEvent.change(sunMin, { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText(/Common Name/i), { target: { value: 'Shade Moss' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Plant Species/i }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0]![0].matureWidthFt).toBe(7.5);
    expect(onSave.mock.calls[0]![0].sunMinHours).toBe(0);
  });

  it('ignores stale in-flight Auto-Fill Specs responses after modal closes and reopens', async () => {
    let resolveLookup: (value: Response) => void = () => {};
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveLookup = resolve;
        }),
    );

    const existing = {
      id: 'custom-existing',
      code: 'EXS',
      commonName: 'Existing Plant',
      botanicalName: 'Plantus existus',
      stratum: 'Perennial' as const,
      foliage: 'Deciduous' as const,
      matureWidthFt: 3,
      yearOneWidthFt: 1.5,
      matureHeightFt: 2,
      sunMinHours: 4,
      sunMaxHours: 8,
      zoneMin: 5,
      zoneMax: 8,
      moisture: ['Medium'] as ('Dry' | 'Medium' | 'Wet')[],
      bloomSeason: 'Summer',
      bloomColor: '#D46A8E',
      foliageColor: '#4E7D48',
      isCustom: true,
      notes: '',
    };

    const { rerender } = render(
      <CustomPlantModal isOpen={true} onClose={vi.fn()} onSave={vi.fn()} />,
    );

    fireEvent.change(screen.getByLabelText(/Common Name/i), {
      target: { value: 'Zzyzx Lookup' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Auto-Fill Specs/i }));
    expect(screen.getByRole('button', { name: /Looking up/i })).toBeDisabled();

    // Close and reopen in edit mode for a different species before lookup resolves
    rerender(<CustomPlantModal isOpen={false} onClose={vi.fn()} onSave={vi.fn()} />);
    rerender(
      <CustomPlantModal
        isOpen={true}
        initialSpecies={existing}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /Auto-Fill Specs/i })).toBeEnabled();
    expect(screen.getByLabelText(/Common Name/i)).toHaveValue('Existing Plant');

    // Now resolve the stale lookup response
    resolveLookup(
      new Response(
        JSON.stringify({
          results: [{ name: 'Zzyzxia wrong', rank: 'species', preferred_common_name: 'Wrong' }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    await waitFor(() => {
      expect(screen.getByLabelText(/Common Name/i)).toHaveValue('Existing Plant');
    });
  });

  it('short-circuits local matches with AI override button and preserves form values if forced AI fails', async () => {
    const localSettings: VisionSettings = {
      ...getDefaultVisionSettings(),
      mode: 'local-openai',
      localEndpointUrl: 'http://127.0.0.1:8080/v1',
      localModel: 'Qwen4-35B-A3B-GGUF',
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, error: { message: 'VLM offline' } }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      }),
    );

    render(
      <CustomPlantModal
        isOpen={true}
        visionSettings={localSettings}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Common Name/i), {
      target: { value: "Oakleaf Hydrangea 'Alice'" },
    });
    fireEvent.click(screen.getByRole('button', { name: /Auto-Fill Specs/i }));

    await waitFor(() => {
      expect(screen.getByText(/Pre-filled from matching North American catalog template/i)).toBeInTheDocument();
    });
    expect(fetchSpy).not.toHaveBeenCalled();

    const savedBotanical = (screen.getByLabelText(/Botanical Name/i) as HTMLInputElement).value;
    const forceBtn = screen.getByRole('button', { name: /Lookup with AI instead/i });
    fireEvent.click(forceBtn);

    await waitFor(() => {
      expect(screen.getByText(/VLM offline/i)).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/Botanical Name/i)).toHaveValue(savedBotanical);
  });
});
