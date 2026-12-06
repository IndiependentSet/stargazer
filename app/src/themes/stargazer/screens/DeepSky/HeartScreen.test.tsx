import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { planWeek } from '../../../../domain/deepSky';
import type { Level } from '../../../../domain/types';
import { HeartScreen } from './HeartScreen';

const figure: Level = {
  nodes: [{ c: 0, r: 0 }, { c: 1, r: 0 }, { c: 2, r: 0 }], edges: [[0, 1], [1, 2]], adj: [[1], [0, 2], [1]], k: 1, sol: [1], stars: 1,
};

describe('HeartScreen', () => {
  const plan = planWeek(9);
  it('names the Heart and votes for one of the fleet\'s names', () => {
    const onSave = vi.fn();
    render(<HeartScreen plan={plan} figure={figure} choice={null} onSave={onSave} onBack={() => {}} />);
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    fireEvent.change(screen.getByLabelText('Your name for it'), { target: { value: '  Kettle Heart ' } });
    fireEvent.click(screen.getByRole('radio', { name: plan.heartNames[1] }));
    fireEvent.click(screen.getByRole('button', { name: 'Name it and vote' }));
    expect(onSave).toHaveBeenCalledWith({ name: 'Kettle Heart', vote: plan.heartNames[1] });
  });
  it('says what was chosen once it is saved', () => {
    render(<HeartScreen plan={plan} figure={figure} choice={{ name: plan.heartNames[0], vote: plan.heartNames[2] }} onSave={() => {}} onBack={() => {}} />);
    expect(screen.getByText(new RegExp(`your vote is in for “${plan.heartNames[2]}”`))).toBeTruthy();
    expect(screen.getByRole('radio', { name: plan.heartNames[2] }).getAttribute('aria-checked')).toBe('true');
  });
});
