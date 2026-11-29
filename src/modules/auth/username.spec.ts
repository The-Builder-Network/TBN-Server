import {
  normaliseUsername,
  usernameBase,
  usernameProblem,
} from './username.js';

describe('username rules', () => {
  it.each(['john-smith', 'abc', 'a1b2', 'j0hn'])('accepts %s', (u) =>
    expect(usernameProblem(u)).toBeNull(),
  );

  it.each([
    'ab',
    'a'.repeat(31),
    'John',
    'john smith',
    'john_smith',
    '-john',
    'john-',
    'jo--hn',
    'admin',
    'profile',
    'deleted-abc',
  ])('rejects %s', (u) => expect(usernameProblem(u)).not.toBeNull());

  it('normalises case, whitespace and a leading @', () => {
    expect(normaliseUsername('  @John-Smith ')).toBe('john-smith');
  });

  it('derives a valid base from the name', () => {
    expect(usernameBase('John Smith')).toBe('johnsmith');
    expect(usernameBase('Al')).toBe('aluser');
    expect(usernameProblem(usernameBase('!!'))).toBeNull();
    expect(usernameBase('x'.repeat(80)).length).toBeLessThanOrEqual(26);
  });
});
