#!/usr/bin/env node
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { check, CONFIG, findRoot, GitError, judgeTarget, loadLane, normalizePattern, parseConfig, preToolUse, saveLane } from '../src/index.js';

const USAGE = `staylane - keep an AI agent inside the files of its task

Usage:
  staylane allow <pattern ...>   the task may change these files (adds to the list)
  staylane deny <pattern ...>    never change these, even if allowed
  staylane show                  print the lane
  staylane clear                 remove the lane
  staylane check                 compare changed files in git with the lane
  staylane test <path ...>       would an edit of this path be allowed?
  staylane hook                  Claude Code PreToolUse hook (reads JSON on stdin)

Options:
  --base <ref>   check: also look at commits since the branch left this ref
  --json         machine-readable output (show, check, test)
  --version, --help

Patterns start at the project root and are stored in ${CONFIG}. Quote them, or the shell expands them.
  *  any name    **  any number of folders    ?  one character    {a,b}  either
  src/auth covers the folder and everything in it. "**/.env" means .env in any folder.

Exit codes: 0 all changes are inside, 1 something is outside, 2 bad usage, no lane, or git failed.
`;

class UserError extends Error {}

function main() {
  const { values: opt, positionals } = parseArgs({
    allowPositionals: true,
    options: { base: { type: 'string' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } },
  });
  if (opt.version) return print(`${JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version}\n`);
  if (opt.help) return print(USAGE);
  const [verb, ...args] = positionals;
  if (opt.base !== undefined && verb !== 'check') throw new UserError('--base works only with check.');

  if ((verb === 'allow' || verb === 'deny') && args.length) return add(verb, args);
  if (verb === 'test' && args.length) return runTest(args, opt);
  if (!args.length) {
    if (verb === 'show') return show(opt);
    if (verb === 'clear') return clear();
    if (verb === 'check') return runCheck(opt);
  }
  process.stderr.write(USAGE);
  return 2;
}

function add(verb, patterns) {
  const root = findRoot(process.cwd()) ?? process.cwd();
  const file = join(root, CONFIG);
  const lane = existsSync(file) ? read(() => parseConfig(readFileSync(file, 'utf8'))) : { allow: [], deny: [] };
  const added = read(() => patterns.map(normalizePattern));
  lane[verb] = [...new Set([...lane[verb], ...added])];
  saveLane(file, lane);
  describe(lane);
  for (const pattern of added) {
    if (verb === 'deny' && !pattern.includes('/')) console.log(`Note: ${pattern} means only the project root. For every folder use "**/${pattern}".`);
  }
  return 0;
}

// File names come from the repository and may contain terminal escape codes.
const printable = (path) => path.replace(/[\u0000-\u001f\u007f-\u009f]/g, '?');

function show(opt) {
  const lane = requireLane();
  if (opt.json) return print(`${JSON.stringify({ allow: lane.allow, deny: lane.deny }, null, 2)}\n`);
  describe(lane);
  return 0;
}

function describe({ allow, deny }) {
  console.log(`May change: ${allow.length ? allow.join(', ') : 'everything that is not denied'}`);
  if (deny.length) console.log(`Never:      ${deny.join(', ')}`);
}

function clear() {
  const root = findRoot(process.cwd());
  const file = root && join(root, CONFIG);
  if (!file || !existsSync(file)) { console.log('No lane is set.'); return 0; }
  rmSync(file);
  console.log(`Removed ${CONFIG}. Nothing is restricted now.`);
  return 0;
}

function runCheck(opt) {
  const lane = requireLane();
  const result = check(lane, { base: opt.base });
  if (opt.json) { print(`${JSON.stringify(result, null, 2)}\n`); return result.ok ? 0 : 1; }
  const total = result.inside.length + result.outside.length;
  if (result.ok) console.log(total ? `All ${total === 1 ? 'changes (1 file)' : `${total} changed files`} are inside the lane.` : 'No changes.');
  else {
    console.log(`Outside the lane: ${result.outside.length} of ${total} changed files`);
    for (const { status, path, reason } of result.outside) console.log(`  ${status}  ${printable(path)}${reason === 'outside the lane' ? '' : `  (${reason})`}`);
    console.log('');
    describe(lane);
  }
  if (result.laneChanged) console.log(`Note: ${CONFIG} itself was changed. Make sure that was you.`);
  return result.ok ? 0 : 1;
}

function runTest(paths, opt) {
  const lane = requireLane();
  const results = paths.map((target) => ({ target, ...judgeTarget(lane, target, process.cwd()) }));
  if (opt.json) print(`${JSON.stringify(results, null, 2)}\n`);
  else for (const { target, ok, path, reason } of results) console.log(`${ok ? 'inside ' : 'outside'}  ${target}${ok ? '' : `  (${path === target ? '' : `${path}: `}${reason})`}`);
  return results.every((r) => r.ok) ? 0 : 1;
}

function requireLane() {
  const lane = read(() => loadLane(process.cwd()));
  if (!lane) throw new UserError('No lane is set. Start with: staylane allow "src/**"');
  return lane;
}

function read(action) {
  try { return action(); } catch (error) { throw new UserError(error.message); }
}

// The hook must never break a session: on any problem it stays silent and the edit goes on.
function hook() {
  try {
    const output = preToolUse(JSON.parse(readFileSync(0, 'utf8')));
    if (output) process.stdout.write(JSON.stringify(output));
  } catch (error) {
    if (process.env.STAYLANE_DEBUG) console.error(error);
  }
  return 0;
}

function print(data) { process.stdout.write(data); return 0; }

try {
  process.exitCode = process.argv[2] === 'hook' ? hook() : main();
} catch (error) {
  const usage = error.code?.startsWith?.('ERR_PARSE_ARGS');
  if (!usage && !(error instanceof UserError) && !(error instanceof GitError)) throw error;
  process.stderr.write(usage ? `${error.message}\n\n${USAGE}` : `staylane: ${error.message}\n`);
  process.exitCode = 2;
}
