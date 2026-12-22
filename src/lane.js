import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { matchGlob, normalizePattern } from './glob.js';
import { IGNORE_CASE, mainOfWorktree, placesInside, samePath } from './paths.js';

export const CONFIG = '.staylane.json';
export const OUTSIDE = 'outside the project';

/** The project root: the closest folder with .staylane.json or .git, going up from `from`. */
export function findRoot(from) {
  for (let dir = resolve(from); ;) {
    if (existsSync(join(dir, CONFIG)) || existsSync(join(dir, '.git'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * @returns {{ root: string, file: string, allow: string[], deny: string[] } | null} null when no lane is set
 * @throws {Error} when the file is damaged
 */
export function loadLane(from) {
  const root = findRoot(from);
  if (!root) return null;
  let file = join(root, CONFIG);
  if (!existsSync(file)) {
    const main = mainOfWorktree(root);
    if (!main || !existsSync(join(main, CONFIG))) return null;
    file = join(main, CONFIG);
  }
  const lane = { root, file, ...parseConfig(readFileSync(file, 'utf8')) };
  return lane.allow.length || lane.deny.length ? lane : null;
}

export function parseConfig(json) {
  let data;
  try { data = JSON.parse(json.replace(/^\ufeff/, '')); } catch (error) { throw new Error(`${CONFIG} is not valid JSON: ${error.message}`); }
  const list = (name) => {
    const value = data?.[name] ?? [];
    if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) throw new Error(`${CONFIG}: "${name}" must be a list of patterns.`);
    return value.map(normalizePattern);
  };
  return { allow: list('allow'), deny: list('deny') };
}

export const saveLane = (file, { allow, deny }) => writeFileSync(file, `${JSON.stringify({ allow, deny }, null, 2)}\n`);

/**
 * Is a path (relative to the root, with `/`) inside the lane? Deny wins. With no allow patterns, everything
 * that is not denied is inside.
 * @returns {{ ok: boolean, denied?: string }} denied: the deny pattern that matched
 */
export function judge(lane, path, options = { ignoreCase: IGNORE_CASE }) {
  const denied = lane.deny.find((p) => matchGlob(p, path, options));
  if (denied) return { ok: false, denied };
  return { ok: !lane.allow.length || lane.allow.some((p) => matchGlob(p, path, options)) };
}

/**
 * The same question for a path as a tool receives it: absolute, relative, with `..`, through links.
 * @returns {{ ok: boolean, path: string, reason?: string }}
 */
export function judgeTarget(lane, target, cwd = lane.root) {
  let places = placesInside(rootFor(lane, target, cwd), target, cwd);
  if (!places) return { ok: false, path: target, reason: OUTSIDE };
  if (IGNORE_CASE) places = places.map((p) => p.normalize('NFC'));
  if (places.some((p) => (IGNORE_CASE ? p.toLowerCase() : p) === CONFIG)) return { ok: false, path: CONFIG, reason: 'the lane itself' };
  for (const path of places) {
    const { ok, denied } = judge(lane, path);
    if (!ok) return { ok, path, reason: denied ? `blocked by the deny pattern ${denied}` : 'outside the lane' };
  }
  return { ok: true, path: places[0] };
}

/** A subagent may work in a git worktree of this project. The same patterns apply there, from the root of that worktree. */
function rootFor(lane, target, cwd) {
  const root = findRoot(dirname(resolve(cwd, target)));
  if (!root || samePath(root, lane.root)) return lane.root;
  const main = mainOfWorktree(root);
  return main && samePath(main, dirname(lane.file)) ? root : lane.root;
}
