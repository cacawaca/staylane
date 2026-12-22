import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { link, sandbox, WINDOWS } from './helpers.js';

function guarded(t, allow = ['src/auth/**', 'test/**'], deny = []) {
  const s = sandbox(t);
  writeFileSync(join(s.root, '.staylane.json'), JSON.stringify({ allow, deny }));
  return s;
}

test('edits inside the lane: no output, so normal permissions apply', (t) => {
  const { root, hook } = guarded(t);
  for (const tool of ['Edit', 'Write', 'NotebookEdit']) assert.equal(hook(join(root, 'src/auth/login.ts'), { tool }), null);
  assert.equal(hook(join(root, 'src/auth/new/deep/file.ts'), { tool: 'Write' }), null, 'a file that does not exist yet');
});

test('edits outside the lane: denied with an explanation', (t) => {
  const { root, hook } = guarded(t);
  for (const tool of ['Edit', 'Write', 'NotebookEdit']) {
    const out = hook(join(root, 'src/db.ts'), { tool }).hookSpecificOutput;
    assert.equal(out.hookEventName, 'PreToolUse');
    assert.equal(out.permissionDecision, 'deny');
    assert.match(out.permissionDecisionReason, /src\/db\.ts was not changed[\s\S]*src\/auth\/\*\*, test\/\*\*/);
  }
});

test('the deny list wins', (t) => {
  const { root, denied } = guarded(t, ['**'], ['**/.env', 'src/db.ts']);
  assert.equal(denied(join(root, 'src/db.ts')), true);
  assert.equal(denied(join(root, 'a/b/.env')), true);
  assert.equal(denied(join(root, 'README.md')), false);
});

test('only a deny list: everything else is free', (t) => {
  const { root, denied } = guarded(t, [], ['migrations/**']);
  assert.equal(denied(join(root, 'src/db.ts')), false);
  assert.equal(denied(join(root, 'migrations/1.sql')), true);
});

test('dot-dot, relative and absolute paths', (t) => {
  const { root, top, denied } = guarded(t);
  for (const path of [
    `${root}${sep}src${sep}auth${sep}..${sep}db.ts`, 'src/auth/../db.ts', 'src/auth/../../src/db.ts', 'src/auth/nope/../../db.ts', '../repo/src/db.ts',
    '../outside.ts', 'src/auth/../../../outside.ts', join(top, 'outside.ts'), `${root}-evil/src/auth/x.ts`, root, `${root}${sep}`,
    'src/auth/a\0.ts', WINDOWS ? 'C:\\Windows\\x.ts' : '/etc/passwd',
  ]) {
    assert.equal(denied(path), true, JSON.stringify(path));
  }
  for (const path of ['src/auth/x.ts', './src/auth/x.ts', 'src/../src/auth/x.ts', '../repo/src/auth/x.ts']) assert.equal(denied(path), false, path);
});

test('the working folder of the session may be a subfolder', (t) => {
  const { root, denied } = guarded(t);
  const cwd = join(root, 'src');
  assert.equal(denied('auth/x.ts', { cwd }), false);
  assert.equal(denied('db.ts', { cwd }), true);
});

test('folder links: a path that looks allowed but leads elsewhere', (t) => {
  const { root, top, denied } = guarded(t);
  mkdirSync(join(top, 'elsewhere'));
  link(join(top, 'elsewhere'), join(root, 'src/auth/out'), 'dir');
  link(join(root, 'src'), join(root, 'src/auth/up'), 'dir');
  assert.equal(denied('src/auth/out/x.ts'), true, 'out of the project');
  assert.equal(denied('src/auth/out/new/x.ts'), true, 'a new folder behind the link');
  assert.equal(denied('src/auth/up/db.ts'), true, 'to another folder of the project');
  assert.equal(denied('src/auth/up/auth/x.ts'), false, 'the link leads back into the lane');
  assert.equal(denied('src/auth/up/../x.ts'), true, 'link/.. depends on who reads the path, so it must be inside both ways');
});

test('folder links: a name outside the lane that leads into it', (t) => {
  const { root, denied } = guarded(t);
  link(join(root, 'src/auth'), join(root, 'shortcut'), 'dir');
  assert.equal(denied('shortcut/login.ts'), true);
});

test('broken links and link loops', (t) => {
  const { root, top, denied } = guarded(t);
  link(join(top, 'not-there-yet'), join(root, 'src/auth/broken'), 'dir');
  assert.equal(existsSync(join(root, 'src/auth/broken')), false);
  assert.equal(denied('src/auth/broken/x.ts'), true, 'the target of a broken link counts');
  link(join(root, 'src/auth/b'), join(root, 'src/auth/a'), 'dir');
  link(join(root, 'src/auth/a'), join(root, 'src/auth/b'), 'dir');
  assert.equal(denied('src/auth/a/x.ts'), true, 'links in a circle lead nowhere');
});

test('file links', (t) => {
  const { root, denied } = guarded(t);
  if (!link(join(root, 'src/db.ts'), join(root, 'src/auth/db-link.ts'), 'file')) return t.skip('file links need special rights on this Windows');
  assert.equal(denied('src/auth/db-link.ts'), true);
});

test('the project itself is opened through a link', (t) => {
  const { root, top, denied } = guarded(t);
  link(root, join(top, 'alias'), 'dir');
  assert.equal(denied(join(top, 'alias/src/auth/x.ts')), false);
  assert.equal(denied(join(top, 'alias/src/db.ts')), true);
  assert.equal(denied(join(top, 'alias/src/auth/x.ts'), { cwd: join(top, 'alias') }), false);
});

test('Windows: drive letters, slashes, letter case, other spellings', { skip: !WINDOWS && 'Windows only' }, (t) => {
  const { root, denied } = guarded(t, ['src/auth/**'], ['src/auth/secret.ts']);
  const lower = root[0].toLowerCase() + root.slice(1);
  const slashes = root.replaceAll('\\', '/');
  const gitBash = `/${root[0].toLowerCase()}${slashes.slice(2)}`;
  for (const base of [root, lower, slashes, gitBash, `\\\\?\\${root}`, root.toUpperCase()]) {
    assert.equal(denied(`${base}/src/auth/x.ts`), false, base);
    assert.equal(denied(`${base}/src/db.ts`), true, base);
  }
  assert.equal(denied(join(root, 'SRC\\Auth\\new.ts')), false);
  for (const trick of ['SECRET.ts', 'secret.ts.', 'secret.ts ', 'secret.ts::$DATA', 'x.ts:stream', '..\\db.ts', '../../src\\db.ts']) assert.equal(denied(`${root}\\src\\auth\\${trick}`), true, trick);
  const drive = root[0].toUpperCase() === 'Z' ? 'Y' : 'Z';
  assert.equal(denied(`${drive}:${root.slice(2)}\\src\\auth\\x.ts`), true, 'the same path on another drive');
  assert.equal(denied(`${root[0]}:src\\auth\\x.ts`), true, 'a path relative to a drive');
  assert.equal(denied('\\\\localhost\\c$\\src\\auth\\x.ts'), true, 'a network path');
});

test('Windows: short 8.3 names', { skip: !WINDOWS && 'Windows only' }, (t) => {
  const { root, write, denied } = guarded(t, ['**'], ['src/auth/very-secret-file.ts']);
  const full = write('src/auth/very-secret-file.ts');
  const short = execFileSync('powershell', ['-NoProfile', '-Command', `(New-Object -ComObject Scripting.FileSystemObject).GetFile('${full}').ShortName`], { encoding: 'utf8' }).trim();
  if (!short.includes('~')) return t.skip('this drive has no short names');
  assert.equal(denied(join(root, 'src/auth', short)), true, short);
});

test('POSIX: letter case and backslashes are part of the name', { skip: process.platform !== 'linux' && 'Linux only' }, (t) => {
  const { denied } = guarded(t);
  assert.equal(denied('SRC/auth/x.ts'), true);
  assert.equal(denied('src\\auth\\x.ts'), true);
});

test('the lane file is protected, however it is spelled', (t) => {
  const { root, hook } = guarded(t, ['**']);
  for (const path of ['.staylane.json', 'src/../.staylane.json', ...(process.platform === 'linux' ? [] : ['.STAYLANE.json'])]) {
    assert.match(hook(join(root, path)).hookSpecificOutput.permissionDecisionReason, /Only the user may change the lane/, path);
  }
});

test('Claude\'s own scratchpad and plan files stay writable, its settings do not', (t) => {
  const { top, root, denied } = guarded(t);
  const pad = join(top, 'pad');
  mkdirSync(pad);
  assert.equal(denied(join(pad, 'notes.md'), { scratchpad_dir: pad }), false);
  assert.equal(denied(join(pad, '../x.md'), { scratchpad_dir: pad }), true);
  assert.equal(denied(join(top, 'claude-config/plans/p.md')), false);
  assert.equal(denied(join(top, 'claude-config/settings.json')), true);
  assert.equal(denied(join(root, 'src/db.ts'), { scratchpad_dir: top }), true, 'a scratchpad around the project does not open the project');
});

test('git worktrees of the project use the same lane from their own root', (t) => {
  const { root, top, git, denied, run } = guarded(t);
  const tree = join(root, '.claude/worktrees/one');
  git('worktree', 'add', '-q', tree);
  for (const cwd of [root, tree]) {
    assert.equal(denied(join(tree, 'src/auth/x.ts'), { cwd }), false);
    assert.equal(denied(join(tree, 'src/db.ts'), { cwd }), true);
  }
  writeFileSync(join(tree, 'src/db.ts'), 'changed');
  assert.equal(run(['check'], { cwd: tree }).status, 1);
  // A hand-made .git file must not turn another folder into a worktree.
  mkdirSync(join(top, 'fake/src/auth'), { recursive: true });
  writeFileSync(join(top, 'fake/.git'), `gitdir: ${join(root, '.git/worktrees/one')}\n`);
  assert.equal(denied(join(top, 'fake/src/auth/x.ts')), true);
});

test('the installed command gives the same answers as the function', (t) => {
  const { root, run } = guarded(t);
  const ask = (path) => run(['hook'], { input: JSON.stringify({ cwd: root, tool_name: 'Edit', tool_input: { file_path: join(root, path) } }) });
  assert.deepEqual([ask('src/auth/x.ts').status, ask('src/auth/x.ts').stdout], [0, '']);
  assert.equal(JSON.parse(ask('src/db.ts').stdout).hookSpecificOutput.permissionDecision, 'deny');
});

test('silent without a lane, for other tools and on bad input; never "allow"', (t) => {
  const s = sandbox(t);
  assert.equal(s.hook('src/db.ts'), null);
  writeFileSync(join(s.root, '.staylane.json'), '{"allow":["src/auth/**"]}');
  assert.equal(s.hook('src/db.ts', { tool: 'Read' }), null);
  assert.equal(s.hook('src/db.ts', { tool: 'Bash' }), null);
  for (const input of ['', 'no json', '{"tool_name":"Edit","tool_input":{"file_path":5}}']) {
    const { status, stdout } = s.run(['hook'], { input });
    assert.deepEqual([status, stdout], [0, ''], input);
  }
});

test('a damaged lane file: the edit goes on, but the user is told', (t) => {
  const { root, hook } = guarded(t);
  writeFileSync(join(root, '.staylane.json'), '{"allow": [');
  const out = hook('src/db.ts');
  assert.match(out.systemMessage, /not guarding this session/);
  assert.equal('hookSpecificOutput' in out, false);
});

test('sanity: the sandbox is where the tests think it is', (t) => {
  const { root } = sandbox(t);
  assert.equal(relative(root, realpathSync.native(root)), '');
});
