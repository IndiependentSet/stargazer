import { render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const repo = vi.hoisted(() => ({ myMessages: vi.fn(), messagesSeen: vi.fn() }));
vi.mock('../../../../services/repositories/reports', () => repo);
const { useMessages } = await import('../../../../game/account/useMessages');
const { Messages } = await import('./Messages');

function Host() {
  const state = useMessages('u1');
  return <><output>{state.unread} unread</output><Messages state={state} /></>;
}

it('shows a decision with its note and how to contest it, and marks it read once', async () => {
  repo.messagesSeen.mockResolvedValue({ ok: true, data: null });
  repo.myMessages.mockResolvedValue({ ok: true, data: [{ id: 1, mine: true, what: 'picture', handle: 'me', reason: 'abusive', status: 'removed', note: 'Nudity', decided_at: '2027-01-01T00:00:00Z', seen: false }] });
  render(<Host />);
  expect(await screen.findByText('Your picture was removed')).toBeTruthy();
  expect(screen.getByText('“Nudity”')).toBeTruthy();
  expect(screen.getByText(/Think a decision is wrong/)).toBeTruthy();
  await waitFor(() => expect(screen.getByText('0 unread')).toBeTruthy());
  expect(repo.messagesSeen).toHaveBeenCalledOnce();
});
