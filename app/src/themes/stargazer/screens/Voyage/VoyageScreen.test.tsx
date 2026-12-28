import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PAYMENTS_OFF, type Access } from '../../../../domain/access';
import { scoreRun } from '../../../../domain/scoring';
import type { CampaignClear } from '../../../../domain/types';
import { VoyageScreen } from './VoyageScreen';

const pool = vi.hoisted(() => vi.fn(() => 'published'));
vi.mock('../../../../game/hooks/usePoolPublished', () => ({ usePoolPublished: pool }));

const FREE: Access = { ...PAYMENTS_OFF, paymentsOn: true, voyageFreeUntil: 10 };
const clears = (n: number) => new Map(Array.from({ length: n }, (_, i): [number, CampaignClear] =>
  [i + 1, { levelNo: i + 1, run: scoreRun({ stars: 1, k: 2 }, 2), campaignStars: 3 }]));
function show(cleared: number, access: Access | null) {
  const on = { onLocked: vi.fn(), onOpenLevel: vi.fn() };
  render(<VoyageScreen signedIn clears={clears(cleared)} persistence="server" access={access} onSignIn={vi.fn()} onBack={vi.fn()} {...on} />);
  return on;
}

describe('VoyageScreen', () => {
  it('sells nothing while payments are off or unknown', async () => {
    for (const access of [PAYMENTS_OFF, null]) {
      const on = show(10, access);
      (await screen.findByRole('button', { name: 'Fly to 1' })).click();
      expect(on.onOpenLevel).toHaveBeenCalledWith(11);
      expect(screen.getByRole('tab', { name: 'Mars' })).toBeDisabled();
      document.body.innerHTML = '';
    }
  });
  it('leaves the free worlds alone and locks the ones after them', () => {
    const on = show(5, FREE);
    expect(screen.getByRole('button', { name: 'Fly to 6' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'The Moon' })).toBeEnabled();
    screen.getByRole('tab', { name: 'Mercury, locked' }).click();
    expect(on.onLocked).toHaveBeenCalledOnce();
  });
  it('locks the level after the free ones on, charted ones too, and opens the offer instead of the level', () => {
    const on = show(11, FREE);
    screen.getByRole('button', { name: /Level 1, charted, locked/ }).click();
    screen.getByRole('button', { name: 'Open the voyage' }).click();
    expect(on.onLocked).toHaveBeenCalledTimes(2);
    expect(on.onOpenLevel).not.toHaveBeenCalled();
  });
  it('is all open to an early player', () => {
    show(30, { ...FREE, voyage: true, voyageSource: 'early_player' });
    expect(screen.getByRole('button', { name: 'Fly to 9' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /locked/ })).toBeNull();
  });
  it('has nothing to buy before any skies are published', () => {
    pool.mockReturnValue('empty');
    const on = show(11, FREE);
    expect(screen.queryByRole('button', { name: 'Open the voyage' })).toBeNull();
    expect(screen.queryByRole('tab', { name: /locked/ })).toBeNull();
    expect(on.onLocked).not.toHaveBeenCalled();
    pool.mockReturnValue('published');
  });
});
