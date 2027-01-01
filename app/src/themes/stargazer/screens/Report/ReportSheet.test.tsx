import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportButton } from '../../kit/ReportButton';

const reportPlayer = vi.hoisted(() => vi.fn());
vi.mock('../../../../services/repositories/reports', () => ({ reportPlayer }));
const { ReportProvider } = await import('./ReportProvider');

const show = (avatar: string | null, signedIn = true) =>
  render(<ReportProvider signedIn={signedIn}><ReportButton player={{ id: 'p1', username: 'rude', avatar }} /></ReportProvider>);
const open = () => userEvent.click(screen.getByRole('button', { name: 'Report @rude' }));
beforeEach(() => { vi.clearAllMocks(); reportPlayer.mockResolvedValue({ ok: true, data: null }); });

describe('reporting a player', () => {
  it('is not offered to a signed-out player', () => {
    show(null, false);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('reports the photo, or the handle when they pick it', async () => {
    show('data:image/jpeg;base64,AAAA');
    await open();
    await userEvent.click(screen.getByRole('tab', { name: 'Handle' }));
    await userEvent.click(screen.getByRole('radio', { name: /Insulting/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(reportPlayer).toHaveBeenCalledWith('p1', 'handle', 'abusive', '');
    await userEvent.click(await screen.findByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers only the handle without a photo, and wants a reason and, when that says too little, an explanation', async () => {
    show('icon:comet');
    await open();
    expect(screen.queryByRole('tab')).toBeNull();
    const send = screen.getByRole('button', { name: 'Send report' });
    expect(send).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: 'Against the law' }));
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: 'Tell us why' }), 'a threat');
    await userEvent.click(send);
    expect(reportPlayer).toHaveBeenCalledWith('p1', 'handle', 'illegal', 'a threat');
  });

  it('keeps what was written when sending fails, and closes on Escape', async () => {
    reportPlayer.mockResolvedValue({ ok: false, error: 'boom' });
    show(null);
    await open();
    await userEvent.type(screen.getByRole('textbox'), 'hello');
    await userEvent.click(screen.getByRole('radio', { name: /Insulting/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText(/Couldn’t send/)).toBeTruthy();
    expect(screen.getByRole('textbox')).toHaveValue('hello');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
