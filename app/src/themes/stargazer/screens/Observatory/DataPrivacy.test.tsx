import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const repo = vi.hoisted(() => ({ exportMyData: vi.fn(), deleteMyAccount: vi.fn() }));
vi.mock('../../../../services/repositories/auth', () => repo);
const { DataPrivacy } = await import('./DataPrivacy');

beforeEach(() => vi.clearAllMocks());

describe('Privacy and data', () => {
  it('deletes the account only after a second yes', async () => {
    repo.deleteMyAccount.mockResolvedValue({ ok: true, data: null });
    const onDeleted = vi.fn();
    render(<DataPrivacy onDeleted={onDeleted} onMessages={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /Delete my account/ }));
    expect(repo.deleteMyAccount).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete everything' }));
    expect(repo.deleteMyAccount).toHaveBeenCalledOnce();
    expect(onDeleted).toHaveBeenCalled();
  });

  it('can be backed out of, and says so when it fails', async () => {
    repo.deleteMyAccount.mockResolvedValue({ ok: false, error: 'boom' });
    const onDeleted = vi.fn();
    render(<DataPrivacy onDeleted={onDeleted} onMessages={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /Delete my account/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Keep my account' }));
    await userEvent.click(screen.getByRole('button', { name: /Delete my account/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete everything' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was changed');
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('hands over the copy as a file', async () => {
    repo.exportMyData.mockResolvedValue({ ok: true, data: { profile: { username: 'vega' } } });
    const createObjectURL = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<DataPrivacy onDeleted={vi.fn()} onMessages={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /Download my data/ }));
    await vi.waitFor(() => expect(click).toHaveBeenCalled());
    expect(createObjectURL).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
