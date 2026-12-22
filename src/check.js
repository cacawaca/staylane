import { relative } from 'node:path';
import { changedFiles } from './git.js';
import { CONFIG, judge } from './lane.js';

/** Compares what changed in git with the lane, no matter which program made the change. */
export function check(lane, { base } = {}) {
  const inside = [];
  const outside = [];
  let laneChanged = false;
  for (const change of changedFiles(lane.root, base)) {
    if (change.path === CONFIG) { laneChanged = change.status !== '?'; continue; }
    const { ok, denied } = change.path.startsWith('../') ? { ok: false } : judge(lane, change.path);
    if (ok) inside.push(change);
    else outside.push({ ...change, reason: denied ? `blocked by the deny pattern ${denied}` : 'outside the lane' });
  }
  return { ok: outside.length === 0, inside, outside, laneChanged, allow: lane.allow, deny: lane.deny, config: relative(lane.root, lane.file) };
}
