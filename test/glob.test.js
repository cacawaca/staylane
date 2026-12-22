import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { matchGlob, normalizePattern } from '../src/index.js';

const yes = (pattern, ...paths) => { for (const p of paths) assert.equal(matchGlob(pattern, p), true, `${pattern} should match ${p}`); };
const no = (pattern, ...paths) => { for (const p of paths) assert.equal(matchGlob(pattern, p), false, `${pattern} should not match ${p}`); };

test('single star stays inside one folder, double star does not', () => {
  yes('src/*', 'src/a.ts', 'src/.env');
  no('src/*', 'src/a/b.ts', 'src', 'lib/a.ts', 'xsrc/a.ts');
  yes('src/**', 'src/a.ts', 'src/a/b/c.ts');
  no('src/**', 'srcs/a.ts', 'lib/src/a.ts');
  yes('**/*.test.js', 'a.test.js', 'x/y/a.test.js');
  yes('a/**/z', 'a/z', 'a/b/z', 'a/b/c/z');
  no('a/**/z', 'az', 'a/bz', 'z');
  yes('**', 'anything/at/all');
});

test('a name without a wildcard also covers what is inside', () => {
  yes('src/auth', 'src/auth', 'src/auth/a.ts', 'src/auth/b/c.ts');
  no('src/auth', 'src/authority/a.ts', 'src/auth.ts');
  yes('src/auth/', 'src/auth/a.ts');
  no('src/auth/', 'src/auth');
  yes('**/node_modules', 'a/node_modules/x/y.js');
});

test('question mark, braces, and names with brackets', () => {
  yes('a?.ts', 'ab.ts', 'a\u{1f600}.ts');
  no('a?.ts', 'a.ts', 'a/.ts');
  yes('{src,test}/**/*.{ts,tsx}', 'src/a.ts', 'test/x/b.tsx');
  no('{src,test}/**/*.{ts,tsx}', 'lib/a.ts', 'src/a.js');
  yes('a{b,c{d,e}}', 'ab', 'acd', 'ace');
  yes('app/[id]/(shop)/{slug}.tsx', 'app/[id]/(shop)/{slug}.tsx');
  no('app/[id]/**', 'app/i/page.tsx');
  no('a.b', 'aXb');
});

test('letter case', () => {
  assert.equal(matchGlob('SRC/**', 'src/a.ts'), false);
  assert.equal(matchGlob('SRC/**', 'src/A.ts', { ignoreCase: true }), true);
  assert.equal(matchGlob('caf\u00e9/**', 'cafe\u0301/a'), true, 'the same letter in two Unicode forms');
});

test('agrees with a slow, obvious matcher on random patterns', () => {
  const slow = (p, s) => {
    if (!p.length) return !s.length;
    if (p[0] === '**') return slow(p.slice(1), s) || (s.length > 0 && slow(p, s.slice(1)));
    return s.length > 0 && slowName(p[0], s[0]) && slow(p.slice(1), s.slice(1));
  };
  const slowName = (p, s) => {
    if (!p) return !s;
    if (p[0] === '*') return slowName(p.slice(1), s) || (s !== '' && slowName(p, s.slice(1)));
    return s !== '' && (p[0] === '?' || p[0] === s[0]) && slowName(p.slice(1), s.slice(1));
  };
  let seed = 99;
  const pick = (list) => { seed = (seed * 1103515245 + 12345) % 2147483648; return list[Math.floor((seed / 2147483648) * list.length)]; };
  const make = (names, n) => Array.from({ length: n }, () => pick(names));
  let matched = 0;
  for (let i = 0; i < 20000; i++) {
    const pattern = make(['a', 'b', '**', '*', 'a*', '*b*', '?', 'ab', '*a?'], pick([1, 2, 3, 4]));
    const parts = make(['a', 'b', 'ab', 'aab', 'ba'], pick([1, 2, 3, 4]));
    // The documented extra rule: without a wildcard in the last part, everything inside is covered.
    const expected = slow(pattern, parts) || (!/[*?]/.test(pattern.at(-1)) && slow([...pattern, '**'], parts));
    assert.equal(matchGlob(pattern.join('/'), parts.join('/')), expected, `${pattern.join('/')} on ${parts.join('/')}`);
    if (expected) matched++;
  }
  assert.ok(matched > 2000);
});

test('agrees with path.matchesGlob from Node', { skip: !path.matchesGlob && 'not in this Node version' }, () => {
  for (const pattern of ['src/**', 'src/*', '**/*.ts', 'src/**/*.ts', '*.ts', 'src/a?.ts', '{src,lib}/*.ts']) {
    for (const p of ['src/a.ts', 'src/ab.ts', 'a.ts', 'src/x/y.ts', 'lib/a.ts', 'lib/x/a.js', 'src/x/y/z.ts']) {
      assert.equal(matchGlob(pattern, p), path.posix.matchesGlob(p, pattern), `${pattern} on ${p}`);
    }
  }
});

test('no exponential time', () => {
  const started = performance.now();
  matchGlob(`${'**/a*a*a*a*/'.repeat(30)}b`, `${'aaaaaaaaaaaaaaaaaaaaaaaaaaaaac/'.repeat(100)}c`);
  assert.ok(performance.now() - started < 1000);
  assert.throws(() => normalizePattern('{a,b}'.repeat(20)), /too many/);
});

test('patterns from the user are cleaned or refused', () => {
  assert.equal(normalizePattern('./src/auth/'), 'src/auth/');
  assert.equal(normalizePattern('src\\auth\\**'), 'src/auth/**');
  assert.equal(normalizePattern('src/../lib/*'), 'lib/*');
  for (const bad of ['', '.', '/etc/**', 'C:\\x', '~/x', '../other/**', 'src/../../x', '**/../../x']) assert.throws(() => normalizePattern(bad), Error, bad);
});
