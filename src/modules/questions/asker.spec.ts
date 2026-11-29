import { ANONYMOUS_NAME, asker } from './questions.service.js';

const q = {
  hideAuthorName: true,
  authorId: 'u1',
  author: { name: 'Jane Doe', avatarUrl: 'https://x/a.png' },
};

describe('asker()', () => {
  it('masks name, avatar and id for anonymous visitors and other users', () => {
    for (const viewer of [undefined, { sub: 'u2', role: 'TRADESPERSON' }]) {
      const out = asker(q, viewer);
      expect(out).toEqual({
        authorName: ANONYMOUS_NAME,
        authorAvatar: undefined,
        authorId: undefined,
        hideAuthorName: true,
        isMine: false,
      });
      expect(JSON.stringify(out)).not.toMatch(/Jane|u1|a\.png/);
    }
  });

  it('reveals the author to themself and to admins', () => {
    expect(asker(q, { sub: 'u1', role: 'HOMEOWNER' })).toMatchObject({
      authorName: 'Jane Doe',
      isMine: true,
    });
    expect(asker(q, { sub: 'a', role: 'ADMIN' }).authorName).toBe('Jane Doe');
  });

  it('shows everyone the name when not hidden', () => {
    expect(asker({ ...q, hideAuthorName: false }).authorName).toBe('Jane Doe');
  });
});
