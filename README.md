# staylane

![staylane: Keeps an agent inside the files of its task](docs/cover.svg)

**You asked the agent to fix the login. It also "improved" the database layer.**

[Русская версия](README.ru.md)

staylane holds a list of files that the current task may change. In Claude Code, a hook blocks edits outside the list before they happen. In any project with git, `staylane check` shows what changed outside the list, whoever changed it.

```console
$ npx github:cacawaca/staylane allow "src/auth/**" "test/**"
May change: src/auth/**, test/**
$ npx github:cacawaca/staylane deny "**/.env"
May change: src/auth/**, test/**
Never:      **/.env
```

When Claude tries to edit `src/db.ts`, the edit does not happen and Claude reads this:

```
staylane: src/db.ts was not changed (outside the lane).
This task may change: src/auth/**, test/**
Never: **/.env
Solve the task inside these files. If that is impossible, stop and tell the user which file you need and why.
Do not make the same change with a shell command, and do not widen the lane yourself.
```

Before you commit:

```console
$ npx github:cacawaca/staylane check
Outside the lane: 2 of 4 changed files
  D  src/billing/pay.ts
  M  src/db.ts

May change: src/auth/**, test/**
Never:      **/.env
```

## Install in Claude Code

```
/plugin marketplace add cacawaca/staylane
/plugin install staylane@staylane
```

Needs Node.js 20 or newer and git. Without a `.staylane.json` in the project the hook does nothing. It only denies or stays silent and never approves an edit, so your permission rules keep working.

## The hook is not a wall

**Bash commands can still change files.** `sed -i`, `mv`, a script or a code generator does not pass through the hook. MCP tools that write files do not either. `staylane check` finds those changes, because it looks at git and not at tools. Use both: the hook keeps an agent on course, the check tells you what really happened.

## Commands

| Command | Effect |
| :- | :- |
| `allow <pattern ...>` | add files that the task may change |
| `deny <pattern ...>` | never change these; wins over `allow` |
| `check` | staged, unstaged, untracked, deleted and renamed files |
| `check --base main` | also the commits made since the branch left `main` |
| `test <path ...>` | would an edit of this path be allowed? |
| `show`, `clear` | print or remove the lane |

`check`, `show` and `test` accept `--json`. Exit codes: 0 all inside, 1 something is outside, 2 bad usage, no lane, or git failed.

An agent can commit its changes, and then a plain `check` sees a clean folder. Use `--base` if your agent commits.

## Patterns

Patterns start at the project root. Quote them, or the shell expands them.

| Pattern | Matches |
| :- | :- |
| `src/*` | files directly in `src` |
| `src/**` | everything in `src` |
| `src/auth` | the folder and everything in it |
| `**/.env` | `.env` in any folder; plain `.env` is only the one in the root |
| `src/**/*.{ts,tsx}` | either ending |
| `app/[id]/(shop)/**` | brackets are ordinary characters |

With only `deny` patterns, everything else is allowed. On Windows and macOS letter case does not matter.

## What the hook sees through

`src/auth/../db.ts`, absolute paths, other drives and drive letters in any case, `/c/project` paths from Git Bash, links that lead out of the lane (broken links and links to missing files too), short Windows names, `file.ts::$DATA` and `file.ts.`. Each of these has a test in a temporary git repository. Edits of `.staylane.json` itself are always denied.

Files outside the project are denied, except Claude's own scratchpad and plan files. Git worktrees of the project use the same patterns from their own root.

## Limits

- The agent can run `staylane allow` or edit `.staylane.json` through Bash. If the file is committed, `check` tells you that it changed.
- `check` does not see files ignored by git, or files outside the repository.
- Hard links are not recognised by the hook.
- If the hook fails or `.staylane.json` is damaged, edits go on as usual. A damaged file is reported to you.

**Related:** Claude Code's own [permission rules](https://code.claude.com/docs/en/permissions.md) can deny edits by path, and are the better place for rules that never change. staylane is for a list that changes with every task, and for the check afterwards.

<!-- family -->
## More tools

Small, no dependencies, one job each.

| | |
| :- | :- |
| **Saving tokens** | [bigreads](https://github.com/cacawaca/bigreads) · [cachebreak](https://github.com/cacawaca/cachebreak) · [codeskim](https://github.com/cacawaca/codeskim) · [ctxbill](https://github.com/cacawaca/ctxbill) · [jsonslim](https://github.com/cacawaca/jsonslim) · [schemabrief](https://github.com/cacawaca/schemabrief) · [abbench](https://github.com/cacawaca/abbench) |
| **Design** | [a11ypeek](https://github.com/cacawaca/a11ypeek) · [contrastfix](https://github.com/cacawaca/contrastfix) · [darkgap](https://github.com/cacawaca/darkgap) · [design-direction](https://github.com/cacawaca/design-direction) · [huekit](https://github.com/cacawaca/huekit) · [offgrid](https://github.com/cacawaca/offgrid) · [sloplook](https://github.com/cacawaca/sloplook) · [spriteproof](https://github.com/cacawaca/spriteproof) |
| **Safety** | [hiddenink](https://github.com/cacawaca/hiddenink) · [redactpipe](https://github.com/cacawaca/redactpipe) · [skillguard](https://github.com/cacawaca/skillguard) |
| **Code and agents** | [shiftbook](https://github.com/cacawaca/shiftbook) · [agentsync](https://github.com/cacawaca/agentsync) · [diffdesk](https://github.com/cacawaca/diffdesk) · [envgap](https://github.com/cacawaca/envgap) · [ghostimport](https://github.com/cacawaca/ghostimport) · [handoff](https://github.com/cacawaca/handoff) · [lazyscan](https://github.com/cacawaca/lazyscan) · [realapi](https://github.com/cacawaca/realapi) · [truexit](https://github.com/cacawaca/truexit) · [winwise](https://github.com/cacawaca/winwise) |
| **Building AI apps** | [anytoken](https://github.com/cacawaca/anytoken) · [fakellm](https://github.com/cacawaca/fakellm) · [jsonmend](https://github.com/cacawaca/jsonmend) · [mcpcheck](https://github.com/cacawaca/mcpcheck) · [mdchunk](https://github.com/cacawaca/mdchunk) · [minieval](https://github.com/cacawaca/minieval) · [sturdyfetch](https://github.com/cacawaca/sturdyfetch) |
| **Text and data** | [csvpeek](https://github.com/cacawaca/csvpeek) · [deslop](https://github.com/cacawaca/deslop) · [i18ngap](https://github.com/cacawaca/i18ngap) · [keepaccents](https://github.com/cacawaca/keepaccents) · [readmeproof](https://github.com/cacawaca/readmeproof) · [texttraps](https://github.com/cacawaca/texttraps) · [srtcheck](https://github.com/cacawaca/srtcheck) |
<!-- /family -->

## License

MIT
