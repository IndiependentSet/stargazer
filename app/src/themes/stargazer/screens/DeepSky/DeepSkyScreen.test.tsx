import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { planWeek } from '../../../../domain/deepSky';
import { DeepSkyScreen } from './DeepSkyScreen';

describe('DeepSkyScreen', () => {
  const plan = planWeek(20);
  it('shows the week\'s seven stops as cards, marks today and opens one', () => {
    const onOpen = vi.fn();
    render(<DeepSkyScreen plan={plan} today={plan.firstDay + 2} offset={0} onWeek={() => {}} onOpen={onOpen} onBack={() => {}} />);
    expect(screen.getByText(plan.system)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) · / })).toHaveLength(7);
    expect(screen.getAllByText('Today')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /^Wed · .*, today\./ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Sun · Heart of/ }));
    expect(onOpen).toHaveBeenCalledWith(plan.stops[6]);
  });
  it('gives every stop the sign of each of its twists, explained once in the legend', () => {
    render(<DeepSkyScreen plan={plan} today={0} offset={0} onWeek={() => {}} onOpen={() => {}} onBack={() => {}} />);
    const cards = screen.getAllByRole('button', { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) · / });
    cards.forEach((c, i) => expect([...c.querySelectorAll('[data-twist]')].map(e => e.getAttribute('data-twist'))).toEqual(plan.stops[i].twists));
    const legend = screen.getByRole('list', { name: "This week's twists" });
    expect(legend.querySelectorAll('li')).toHaveLength(new Set(plan.stops.flatMap(s => s.twists)).size);
  });
  it('shows the name the player gave the Heart', () => {
    render(<DeepSkyScreen plan={plan} heartName="The Silver Kite" today={0} offset={0} onWeek={() => {}} onOpen={() => {}} onBack={() => {}} />);
    expect(screen.getByRole('button', { name: /^Sun · .*You named it The Silver Kite/ })).toBeTruthy();
    expect(screen.getByText('“The Silver Kite”')).toBeTruthy();
  });
  it('moves between weeks', () => {
    const onWeek = vi.fn();
    render(<DeepSkyScreen plan={plan} today={0} offset={0} onWeek={onWeek} onOpen={() => {}} onBack={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Week after' }));
    expect(onWeek).toHaveBeenCalledWith(1);
  });
});
