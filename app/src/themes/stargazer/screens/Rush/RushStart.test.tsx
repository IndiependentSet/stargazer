import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { RushStart as Start } from '../../../../domain/access';
import type { RunSummary } from '../../../../domain/survival';
import { RushStart } from './RushStart';
import { RushSummary } from './RushSummary';

vi.mock('../Board/BoardPanel', () => ({ BoardPanel: () => null }));

const show = (start: Start, onOffer: (() => void) | null = vi.fn()) => {
  const on = { onStart: vi.fn(), onPractice: vi.fn(), onSignIn: vi.fn(), onOffer };
  render(<RushStart start={start} label="Start rush" {...on} />);
  return on;
};
const names = () => screen.getAllByRole('button').map(b => b.textContent);

describe('RushStart', () => {
  it('is one button while there is no limit', () => {
    show({ kind: 'asToday' });
    expect(names()).toEqual(['Start rush']);
    expect(screen.queryByText(/count today/)).toBeNull();
  });
  it('counts today’s runs, and offers nothing while some are left', () => {
    show({ kind: 'counted', run: 2, of: 3, practice: false });
    expect(screen.getByText('Run 2 of 3 is next')).toBeInTheDocument();
    expect(names()).toEqual(['Start rush']);
  });
  it('sends a free player home until tomorrow, with practice on offer', () => {
    const on = show({ kind: 'spent', of: 3, practice: false });
    expect(screen.getByRole('button', { name: 'Back tomorrow' })).toBeDisabled();
    screen.getByRole('button', { name: /Practice now/ }).click();
    expect(on.onOffer).toHaveBeenCalledOnce();
    expect(on.onStart).not.toHaveBeenCalled();
  });
  it('gives a member practice, never another counted run', () => {
    const on = show({ kind: 'spent', of: 3, practice: true });
    expect(names()).toEqual(['Practice run']);
    screen.getByRole('button').click();
    expect(on.onPractice).toHaveBeenCalledOnce();
    expect(screen.getByText(/never go on the board/)).toBeInTheDocument();
  });
  it('asks a visitor to sign in, and offers nothing it cannot sell', () => {
    show({ kind: 'signIn' });
    expect(names()).toEqual(['Sign in to rush']);
  });
  it('says which run counts after a practice one, and puts practice first', () => {
    const onStart = vi.fn(), onPractice = vi.fn();
    const run = { start: { kind: 'counted' as const, run: 3, of: 3, practice: true }, onStart, onPractice, onSignIn: vi.fn(), onOffer: null };
    render(<RushSummary summary={{ sites: 2, perfect: 1, score: 20 } as RunSummary} before={null} isRecord={false} signedIn unsaved={false} recorded={false} userId="u1"
      practice run={run} onSignIn={vi.fn()} onBack={vi.fn()} />);
    expect(names()).toEqual(['Practice again', 'Start a run that counts', 'Back to tonight']);
    screen.getByRole('button', { name: 'Practice again' }).click();
    expect(onStart).not.toHaveBeenCalled();
    screen.getByRole('button', { name: 'Start a run that counts' }).click();
    expect([onPractice, onStart].map(f => f.mock.calls.length)).toEqual([1, 1]);
  });
});
