import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDefaultVisionSettings, type VisionSettings } from '../../services/visionExtraction';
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

  it('shows iNaturalist & Wikipedia attribution banner when matched via public botanical API', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('https://api.inaturalist.org/v1/taxa')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                name: 'Zzyzxia fernalis',
                rank: 'species',
                preferred_common_name: 'Zzyzx Fern',
                wikipedia_url: 'https://en.wikipedia.org/wiki/Zzyzxia_fernalis',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.startsWith('https://en.wikipedia.org/w/api.php')) {
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '1': {
                  extract: 'Zzyzxia fernalis is a shade-loving perennial growing 2 ft tall.',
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
        screen.getByText(/Matched via iNaturalist & Wikipedia — review sun\/spread\./i),
      ).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/Botanical Name/i)).toHaveValue('Zzyzxia fernalis');
  });
});
