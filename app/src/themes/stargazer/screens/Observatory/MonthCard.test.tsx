import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { nightAccess, PAYMENTS_OFF, type Access } from '../../../../domain/access';
import { MonthCard, type MonthArchive } from './MonthCard';

const TODAY = 253;   // 24 December 2026
const FREE: Access = { ...PAYMENTS_OFF, paymentsOn: true };
const days = new Set([TODAY - 1, TODAY - 2]);
const archive = (a: Access, over: Partial<MonthArchive> = {}): MonthArchive =>
  ({ opening: d => nightAccess(a, d, TODAY, days), charted: () => 0, onNight: vi.fn(), onEarlier: vi.fn(), onLater: null, hint: 'hint', ...over });

describe('MonthCard', () => {
  it('is only moons without an archive', () => {
    render(<MonthCard today={TODAY} month={[]} />);
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.getByText('0 of 24 nights played')).toBeInTheDocument();
  });
  it('makes a button of each published past night, locked or open, and of nothing else', () => {
    const a = archive(FREE);
    const { rerender } = render(<MonthCard today={TODAY} month={[]} archive={a} />);
    expect(screen.getAllByRole('button', { name: /Locked/ })).toHaveLength(2);
    screen.getByRole('button', { name: /Wed 23 Dec.*Locked/ }).click();
    expect(a.onNight).toHaveBeenCalledWith(TODAY - 1);
    rerender(<MonthCard today={TODAY} month={[]} archive={archive({ ...FREE, plus: true, voyage: true }, { charted: () => 3 })} />);
    expect(screen.getAllByRole('button', { name: /3 charted in the archive. Open this night/ })).toHaveLength(2);
  });
  it('counts a whole month gone by', () => {
    render(<MonthCard today={TODAY} shown={TODAY - 30} month={[{ day: TODAY - 30, charted: 7, perfect: 7 }]} archive={archive(FREE)} />);
    expect(screen.getByRole('heading', { name: 'November' })).toBeInTheDocument();
    expect(screen.getByText('1 of 30 nights played')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Later month' })).toBeDisabled();
  });
});
