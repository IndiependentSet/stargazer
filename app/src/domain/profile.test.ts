import { describe, expect, it } from 'vitest';
import { cleanUsername, displayName, initial, isEmailHandle, startingUsername } from './profile';

describe('profile helpers', () => {
  it('formats handles', () => {
    expect(displayName({ username: 'ann' })).toBe('@ann');
    expect(displayName(null)).toBe('');
  });
  it('cleans typed handles', () => expect(cleanUsername('Ab C-d_E9!!')).toBe('abcd_e9'));
  it('caps handle length', () => expect(cleanUsername('a'.repeat(30))).toHaveLength(16));
  it('starts a player on a random handle the profiles table accepts', () => {
    expect(startingUsername(() => 0)).toBe('star_aaaaaa');
    expect(startingUsername(() => 0.999999)).toMatch(/^[a-z0-9_]{3,16}$/);
  });
  it('spots a handle made out of the email', () => {
    expect(isEmailHandle('jane_doe_x', 'Jane.Doe+x@mail.com')).toBe(true);
    expect(isEmailHandle('jane_doe_x_k3f9', 'jane.doe.x@mail.com')).toBe(true);
    expect(isEmailHandle('a00', 'a@b.c')).toBe(true);
    expect(isEmailHandle('star_k3f9ab', 'jane.doe@mail.com')).toBe(false);
    expect(isEmailHandle('jane_the_star', 'jane@mail.com')).toBe(false);
    expect(isEmailHandle('jane', null)).toBe(false);
  });
  it('picks an avatar initial', () => {
    expect(initial({ username: 'zed' })).toBe('Z');
    expect(initial(null)).toBe('S');
  });
});
