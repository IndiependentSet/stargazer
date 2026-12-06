import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { planWeek } from '../../../../domain/deepSky';
import { DeepSkyScreen } from './DeepSkyScreen';

describe('DeepSkyScreen', () => {
  const plan = planWeek(20);
  it('lists the week\'s seven stops, marks today and opens one', () => {
    const onOpen = vi.fn();
    render(<DeepSkyScreen plan={plan} today={plan.firstDay + 2} offset={0} onWeek={() => {}} onOpen={onOpen} onBack={() => {}} />);
    expect(screen.getByText(plan.system)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) · / })).toHaveLength(7);
    expect(screen.getByText('Today')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Sun · Heart of/ }));
    expect(onOpen).toHaveBeenCalledWith(plan.stops[6]);
  });
  it('moves between weeks', () => {
    const onWeek = vi.fn();
    render(<DeepSkyScreen plan={plan} today={0} offset={0} onWeek={onWeek} onOpen={() => {}} onBack={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Week after ›' }));
    expect(onWeek).toHaveBeenCalledWith(1);
  });
});
