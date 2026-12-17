import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CustomPlantModal } from './CustomPlantModal';

describe('CustomPlantModal', () => {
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
});
