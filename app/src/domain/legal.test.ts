import { describe, expect, it } from 'vitest';
import { CONTROLLER, isPlaceholder, LEGAL_DRAFT } from './legal';

describe('legal details', () => {
  it('knows a value still to be filled in', () => {
    expect(isPlaceholder('[EMAIL PRIVACY]')).toBe(true);
    expect(isPlaceholder('privacy@example.com')).toBe(false);
  });
  it('is a draft for as long as any detail is missing', () => {
    expect(LEGAL_DRAFT).toBe(isPlaceholder(CONTROLLER.name) || isPlaceholder(CONTROLLER.email));
  });
});
