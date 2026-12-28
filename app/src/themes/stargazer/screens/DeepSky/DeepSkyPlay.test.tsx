import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { planWeek } from '../../../../domain/deepSky';
import { generate } from '../../../../domain/generation';
import { ok } from '../../../../services/result';
import { DeepSkyPlay } from './DeepSkyPlay';

vi.mock('../../../../services/generation/generationClient', () => ({
  generateAsync: async (req: Parameters<typeof generate>[0]) => ok(generate(req)),
}));

describe('DeepSkyPlay', () => {
  it('lets the Heart skip straight to naming', async () => {
    const plan = planWeek(3), onHeartCharted = vi.fn();
    render(<DeepSkyPlay week={3} stop={plan.stops[6]} onBack={() => {}} onHeartCharted={onHeartCharted} />);
    const skip = await waitFor(() => screen.getByRole('button', { name: 'Skip to naming (preview)' }), { timeout: 10_000 });
    fireEvent.click(skip);
    expect(onHeartCharted).toHaveBeenCalledWith(expect.objectContaining({ k: expect.any(Number) }));
  });
  it('offers no skip on a planet', async () => {
    const plan = planWeek(3);
    render(<DeepSkyPlay week={3} stop={plan.stops[0]} onBack={() => {}} onHeartCharted={() => {}} />);
    await waitFor(() => screen.getByRole('button', { name: /Next sky/ }), { timeout: 10_000 });
    expect(screen.queryByRole('button', { name: /Skip to naming/ })).toBeNull();
  });
});
