import { describe, expect, it, vi } from 'vitest';

vi.mock('../supabase/client', () => ({ supabase: {}, APP_BASE_URL: 'http://localhost' }));
const { returnUrl } = await import('./auth');

describe('returnUrl', () => {
  it('carries what was open, in a build that knows its own address', () => {
    expect(returnUrl('https://a.example', true, { offer: 'rush' })).toBe('https://a.example/?offer=rush');
  });
  it('is the plain address otherwise, exactly as it was', () => {
    expect(returnUrl('https://a.example', false, { offer: 'rush' })).toBe('https://a.example');
    expect(returnUrl('https://a.example', true)).toBe('https://a.example');
  });
});
