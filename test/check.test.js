import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, loadLane } from '../src/index.js';
import { sandbox } from './helpers.js';

function project(t) {
  const s = sandbox(t);
  s.write('.staylane.json', '{"allow":["src/auth/**"]}');
  const outside = (base) => check(loadLane(s.root), { base }).outside.map((c) => `${c.status} ${c.path}`);
  return { ...s, outside };
}

test('staged, unstaged, untracked and deleted files', (t) => {
  const { root, git, write, run, outside } = project(t);
  write('src/auth/login.ts', 'changed');
  assert.equal(run(['check']).status, 0);
  write('src/db.ts', 'changed');
  write('new folder/\u0444\u0430\u0439\u043b.txt');
  write('staged.txt');
  git('add', 'staged.txt');
  rmSync(join(root, 'docs/a.md'));
  assert.equal(run(['check']).status, 1);
  assert.deepEqual(outside(), ['D docs/a.md', '? new folder/\u0444\u0430\u0439\u043b.txt', 'M src/db.ts', 'A staged.txt']);
});

test('a change that is staged and then undone in the folder is still reported', (t) => {
  const { git, write, outside } = project(t);
  write('src/db.ts', 'changed');
  git('add', '.');
  write('src/db.ts', 'src/db.ts\nline 2\nline 3\nline 4\n');
  assert.deepEqual(outside(), ['M src/db.ts']);
});

test('renames: both ends must be inside', (t) => {
  const { root, git, outside } = project(t);
  renameSync(join(root, 'src/db.ts'), join(root, 'src/auth/db.ts'));
  git('add', '-A', 'src');
  assert.deepEqual(outside(), ['D src/db.ts'], 'moved into the lane');
  git('reset', '-q', '--hard');
  renameSync(join(root, 'src/auth/login.ts'), join(root, 'docs/login.ts'));
  assert.deepEqual(outside(), ['? docs/login.ts'], 'moved out of the lane');
});

test('commits are found with --base', (t) => {
  const { git, write, run, outside } = project(t);
  git('switch', '-qc', 'work');
  write('src/db.ts', 'changed');
  git('commit', '-qam', 'sneaky');
  assert.equal(run(['check']).status, 0, 'a clean working tree');
  assert.deepEqual(outside('main'), ['M src/db.ts']);
  git('switch', '-q', 'main');
  write('docs/a.md', 'main moved on');
  git('commit', '-qam', 'other work');
  git('switch', '-q', 'work');
  assert.deepEqual(outside('main'), ['M src/db.ts'], 'commits of other people on main do not count');
  for (const bad of ['nope', '--output=x', '']) {
    assert.throws(() => outside(bad), /is not a commit or branch/, bad);
  }
  const { status, stderr } = run(['check', '--base', 'nope']);
  assert.deepEqual([status, stderr], [2, 'staylane: "nope" is not a commit or branch in this repository.\n']);
});

test('works from a subfolder and says so when the lane file changed', (t) => {
  const { root, write, run, git } = project(t);
  write('src/db.ts', 'changed');
  const { status, stdout } = run(['check'], { cwd: join(root, 'docs') });
  assert.equal(status, 1);
  assert.match(stdout, /Outside the lane: 1 of 1 changed files\n {2}M {2}src\/db\.ts/);
  assert.doesNotMatch(stdout, /itself was changed/, 'a new, untracked lane file is normal');
  git('add', '.');
  git('commit', '-qm', 'all');
  assert.equal(run(['check']).stdout, 'No changes.\n');
  write('.staylane.json', '{"allow":["**"]}');
  assert.match(run(['check']).stdout, /\.staylane\.json itself was changed/);
});

test('a lane in a subfolder of the repository: the rest is outside', (t) => {
  const { root, write, run } = project(t);
  rmSync(join(root, '.staylane.json'));
  write('docs/.staylane.json', '{"deny":["secret/**"]}');
  write('docs/a.md', 'changed');
  write('src/db.ts', 'changed');
  const result = JSON.parse(run(['check', '--json'], { cwd: join(root, 'docs') }).stdout);
  assert.deepEqual([result.inside.map((c) => c.path), result.outside.map((c) => c.path)], [['a.md'], ['../src/db.ts']]);
});

test('lane commands: allow, deny, show, clear', (t) => {
  const { root, run } = sandbox(t);
  assert.equal(run(['check']).status, 2, 'no lane yet');
  run(['allow', 'src/auth/**', './test/']);
  run(['allow', 'src\\auth\\**'], { cwd: root });
  assert.match(run(['deny', '.env']).stdout, /use "\*\*\/\.env"/);
  assert.deepEqual(JSON.parse(readFileSync(join(root, '.staylane.json'), 'utf8')), { allow: ['src/auth/**', 'test/'], deny: ['.env'] });
  assert.match(run(['show']).stdout, /May change: src\/auth\/\*\*, test\/\nNever: {6}\.env/);
  const { status, stdout } = run(['test', 'src/auth/a.ts', 'src/db.ts', '../x']);
  assert.equal(status, 1);
  assert.match(stdout, /inside {3}src\/auth\/a\.ts\noutside {2}src\/db\.ts {2}\(outside the lane\)\noutside {2}\.\.\/x {2}\(outside the project\)/);
  run(['clear']);
  assert.equal(existsSync(join(root, '.staylane.json')), false);
});

test('bad usage: exit 2, no stack trace, nothing written', (t) => {
  const { root, run } = sandbox(t);
  for (const args of [[], ['allow', '../x'], ['check', 'extra'], ['--nope'], ['show', '--base', 'x']]) {
    const { status, stdout, stderr } = run(args);
    assert.deepEqual([status, stdout], [2, ''], args.join(' '));
    assert.doesNotMatch(stderr, /\n\s+at /);
  }
  assert.equal(existsSync(join(root, '.staylane.json')), false);
  writeFileSync(join(root, '.staylane.json'), '{oops');
  assert.match(run(['check']).stderr, /not valid JSON/);
  run(['allow', 'src/**']);
  assert.equal(readFileSync(join(root, '.staylane.json'), 'utf8'), '{oops', 'a damaged file is not overwritten');
  assert.match(run(['--help']).stdout, /Exit codes/);
});
