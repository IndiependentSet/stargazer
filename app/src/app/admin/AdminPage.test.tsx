import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const isAdmin = vi.fn();
vi.mock('../../services/repositories/admin', () => ({ isAdmin: (...a: unknown[]) => isAdmin(...a) }));
const { AdminPage } = await import('./AdminPage');

describe('AdminPage', () => {
  it('keeps its tools behind sign-in by default', async () => {
    render(<AdminPage current="playground"><div>the tools</div></AdminPage>);
    expect(screen.queryByText('the tools')).toBeNull();
  });
  it('open: shows the page with no sign-in, no admin check and no admin nav', () => {
    render(<AdminPage current="playground" open><div>the tools</div></AdminPage>);
    expect(screen.getByText('the tools')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('Nothing is saved');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(isAdmin).not.toHaveBeenCalled();
  });
});
