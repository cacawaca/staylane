import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { judgeTarget, loadLane, OUTSIDE } from './lane.js';
import { placesInside } from './paths.js';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'MultiEdit']);

/**
 * Claude Code PreToolUse hook. It denies an edit outside the lane or stays silent. It never answers "allow",
 * so the normal permission rules keep working.
 *
 * @param {object} input the hook's stdin JSON
 * @param {Record<string, string|undefined>} [env]
 * @returns {object|null} the hook's stdout JSON, or null for no output
 */
export function preToolUse(input, env = process.env) {
  if (!EDIT_TOOLS.has(input?.tool_name)) return null;
  const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
  if (typeof target !== 'string' || !target) return null;

  const cwd = input.cwd ?? env.CLAUDE_PROJECT_DIR ?? process.cwd();
  let lane;
  try {
    lane = (env.CLAUDE_PROJECT_DIR && loadLane(env.CLAUDE_PROJECT_DIR)) || loadLane(cwd);
  } catch (error) {
    return { systemMessage: `staylane is not guarding this session: ${error.message}` };
  }
  if (!lane) return null;

  const { ok, path, reason } = judgeTarget(lane, target, cwd);
  if (ok || (reason === OUTSIDE && isOwnFolder(input, target, cwd, env))) return null;
  return {
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: explain(lane, path, reason) },
  };
}

function explain(lane, path, reason) {
  const lines = [`staylane: ${path} was not changed (${reason}).`];
  if (reason === 'the lane itself') {
    lines.push('Only the user may change the lane.');
  } else {
    if (lane.allow.length) lines.push(`This task may change: ${lane.allow.join(', ')}`);
    if (lane.deny.length) lines.push(`Never: ${lane.deny.join(', ')}`);
    lines.push('Solve the task inside these files. If that is impossible, stop and tell the user which file you need and why.');
  }
  lines.push('Do not make the same change with a shell command, and do not widen the lane yourself.');
  return lines.join('\n');
}

/** Claude's scratchpad and plan files live outside the project and are not part of anyone's code. */
function isOwnFolder(input, target, cwd, env) {
  const folders = [input.scratchpad_dir, join(env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'plans')];
  return folders.some((folder) => folder && placesInside(resolve(folder), target, cwd) !== null);
}
