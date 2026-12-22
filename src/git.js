import { spawnSync } from 'node:child_process';

export class GitError extends Error {}

function git(root, args) {
  const result = spawnSync('git', ['-c', 'core.quotepath=off', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  if (result.error) throw new GitError(result.error.code === 'ENOENT' ? 'git was not found.' : `git: ${result.error.message}`);
  if (result.status !== 0) throw new GitError((result.stderr.trim().split('\n')[0] || `git ${args[0]} failed`).replace(/^fatal: /, 'git: '));
  return result.stdout;
}

/**
 * Changed files, relative to the root: staged, unstaged and untracked. A rename counts as two changes,
 * because a file disappears from the old place.
 * @param {string} [base] also include everything committed since the branch left this ref
 * @returns {{ status: string, path: string }[]} status: M, A, D, T, U or ? for untracked
 */
export function changedFiles(root, base) {
  const prefix = git(root, ['rev-parse', '--show-prefix']).trim();
  const changes = new Map();
  if (base !== undefined) {
    if (base.startsWith('-')) throw new GitError(`"${base}" is not a commit or branch.`);
    let commit;
    try { commit = git(root, ['rev-parse', '--verify', '--quiet', `${base}^{commit}`]).trim(); } catch { throw new GitError(`"${base}" is not a commit or branch in this repository.`); }
    const start = git(root, ['merge-base', commit, 'HEAD']).trim();
    const fields = git(root, ['diff', '--name-status', '--no-renames', '--no-ext-diff', '-z', start, 'HEAD', '--']).split('\0');
    for (let i = 0; i + 1 < fields.length; i += 2) changes.set(fields[i + 1], fields[i][0]);
  }
  const entries = git(root, ['status', '--porcelain=v1', '--no-renames', '--untracked-files=all', '--ignore-submodules=none', '-z']).split('\0');
  for (const entry of entries) {
    if (!entry) continue;
    const [index, worktree] = entry;
    changes.set(entry.slice(3), index === '?' ? '?' : worktree !== ' ' ? worktree : index);
  }
  // Git counts from the top of the repository. If the lane lives in a subfolder, the rest is outside: ../x
  const local = (path) => (path.startsWith(prefix) ? path.slice(prefix.length) : `../${path}`);
  return Array.from(changes, ([path, status]) => ({ status, path: local(path) })).sort((a, b) => (a.path < b.path ? -1 : 1));
}
