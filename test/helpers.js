import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preToolUse } from '../src/index.js';

export const BIN = fileURLToPath(new URL('../bin/staylane.js', import.meta.url));
export const WINDOWS = process.platform === 'win32';

const FILES = ['src/auth/login.ts', 'src/db.ts', 'test/a.test.ts', 'docs/a.md'];
let repository;
/** A repository with one commit, made once and copied for every test, because starting git is slow on Windows. */
function template() {
  if (repository) return repository;
  repository = mkdtempSync(join(tmpdir(), 'staylane-git-'));
  process.on('exit', () => rmSync(repository, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: repository });
  git('init', '-q', '-b', 'main', '--template=');
  for (const [key, value] of [['user.name', 'Test'], ['user.email', 'test@example.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) git('config', '--local', key, value);
  for (const file of FILES) {
    mkdirSync(dirname(join(repository, file)), { recursive: true });
    writeFileSync(join(repository, file), `${file}\nline 2\nline 3\nline 4\n`);
  }
  git('add', '.');
  git('commit', '-qm', 'start');
  return repository;
}

/** A temporary folder with a git repository in `repo`. Everything is deleted after the test. */
export function sandbox(t) {
  const top = realpathSync.native(mkdtempSync(join(tmpdir(), 'staylane-')));
  t.after(() => rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
  const root = join(top, 'repo');
  mkdirSync(root);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  cpSync(template(), root, { recursive: true });
  const write = (path, content = 'x\n') => {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
    return full;
  };
  const env = { ...process.env, CLAUDE_PROJECT_DIR: root, CLAUDE_CONFIG_DIR: join(top, 'claude-config') };
  const run = (args, { cwd = root, input = '' } = {}) => spawnSync(process.execPath, [BIN, ...args], { cwd, input, encoding: 'utf8', env });
  const hook = (file, { tool = 'Edit', cwd = root, ...extra } = {}) => {
    const key = tool === 'NotebookEdit' ? 'notebook_path' : 'file_path';
    return preToolUse({ hook_event_name: 'PreToolUse', cwd, tool_name: tool, tool_input: { [key]: file }, ...extra }, env);
  };
  const denied = (...args) => hook(...args)?.hookSpecificOutput?.permissionDecision === 'deny';
  return { top, root, git, write, run, hook, denied };
}

/** Folder links work without special rights on Windows as junctions. File links may not: then this returns false. */
export function link(target, path, type) {
  try { symlinkSync(target, path, type === 'dir' && WINDOWS ? 'junction' : type); return true; } catch (error) {
    if (WINDOWS && error.code === 'EPERM') return false;
    throw error;
  }
}
