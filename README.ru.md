# staylane

![staylane: держит агента в границах задачи](docs/cover.svg)

**Вы попросили агента починить вход. Заодно он «улучшил» работу с базой.**

[English version](README.md)

staylane хранит список файлов, которые можно менять в текущей задаче. В Claude Code хук останавливает правки вне списка ещё до записи. В любом проекте с git команда `staylane check` показывает, что изменилось за его пределами, кто бы это ни сделал.

```console
$ npx github:cacawaca/staylane allow "src/auth/**" "test/**"
May change: src/auth/**, test/**
$ npx github:cacawaca/staylane deny "**/.env"
May change: src/auth/**, test/**
Never:      **/.env
```

Когда Claude пробует изменить `src/db.ts`, правка не выполняется, а Claude получает такой ответ:

```
staylane: src/db.ts was not changed (outside the lane).
This task may change: src/auth/**, test/**
Never: **/.env
Solve the task inside these files. If that is impossible, stop and tell the user which file you need and why.
Do not make the same change with a shell command, and do not widen the lane yourself.
```

Перед коммитом:

```console
$ npx github:cacawaca/staylane check
Outside the lane: 2 of 4 changed files
  D  src/billing/pay.ts
  M  src/db.ts

May change: src/auth/**, test/**
Never:      **/.env
```

## Установка в Claude Code

```
/plugin marketplace add cacawaca/staylane
/plugin install staylane@staylane
```

Нужны Node.js 20 или новее и git. Пока в проекте нет `.staylane.json`, хук ничего не делает. Он либо запрещает правку, либо молчит и никогда ничего не одобряет, поэтому ваши правила доступа продолжают работать.

## Хук — не стена

**Команды Bash по-прежнему могут менять файлы.** `sed -i`, `mv`, скрипт или генератор кода проходят мимо хука. MCP-инструменты, которые пишут файлы, тоже. Такие изменения находит `staylane check`: он смотрит в git, а не на инструменты. Используйте оба: хук держит агента в рамках задачи, проверка показывает, что произошло на самом деле.

## Команды

| Команда | Что делает |
| :- | :- |
| `allow <шаблон ...>` | добавить файлы, которые можно менять |
| `deny <шаблон ...>` | никогда не менять; сильнее, чем `allow` |
| `check` | проиндексированные, изменённые, новые, удалённые и переименованные файлы |
| `check --base main` | ещё и коммиты, сделанные после ответвления от `main` |
| `test <путь ...>` | разрешена ли правка этого пути |
| `show`, `clear` | показать или убрать список |

`check`, `show` и `test` понимают `--json`. Коды возврата: 0 — всё внутри, 1 — что-то снаружи, 2 — ошибка в параметрах, список не задан или не сработал git.

Агент может закоммитить свои изменения, и тогда простой `check` увидит чистую папку. Если ваш агент делает коммиты, добавляйте `--base`.

## Шаблоны

Шаблоны считаются от корня проекта. Берите их в кавычки, иначе их раскроет shell.

| Шаблон | Что подходит |
| :- | :- |
| `src/*` | файлы прямо в `src` |
| `src/**` | всё внутри `src` |
| `src/auth` | папка и всё, что в ней |
| `**/.env` | `.env` в любой папке; просто `.env` — только в корне |
| `src/**/*.{ts,tsx}` | любое из двух расширений |
| `app/[id]/(shop)/**` | скобки — обычные символы |

Если заданы только шаблоны `deny`, всё остальное разрешено. В Windows и macOS регистр букв не важен.

## Какие обходные пути хук видит

`src/auth/../db.ts`, абсолютные пути, другие диски и буквы диска в любом регистре, пути `/c/project` из Git Bash, ссылки, ведущие наружу (в том числе битые и на ещё не созданные файлы), короткие имена Windows, `file.ts::$DATA` и `file.ts.`. На каждый случай есть тест во временном git-репозитории. Правки самого `.staylane.json` запрещены всегда.

Файлы вне проекта менять нельзя, кроме собственных черновиков и планов Claude. В git worktree этого проекта действуют те же шаблоны, но от корня worktree.

## Ограничения

- Агент может выполнить `staylane allow` или поправить `.staylane.json` через Bash. Если файл закоммичен, `check` сообщит, что он изменился.
- `check` не видит файлы, которые игнорирует git, и файлы вне репозитория.
- Жёсткие ссылки хук не распознаёт.
- Если хук сломался или `.staylane.json` повреждён, правки проходят как обычно. О повреждённом файле вы получите сообщение.

**Рядом по смыслу:** [правила доступа](https://code.claude.com/docs/en/permissions.md) самого Claude Code тоже умеют запрещать правки по пути, и для постоянных запретов они подходят лучше. staylane нужен для списка, который меняется с каждой задачей, и для проверки после работы.

## Лицензия

<!-- family -->
## Другие инструменты

Маленькие, без зависимостей, каждый делает одно дело.

| | |
| :- | :- |
| **Экономия токенов** | [bigreads](https://github.com/cacawaca/bigreads) · [cachebreak](https://github.com/cacawaca/cachebreak) · [codeskim](https://github.com/cacawaca/codeskim) · [ctxbill](https://github.com/cacawaca/ctxbill) · [jsonslim](https://github.com/cacawaca/jsonslim) · [schemabrief](https://github.com/cacawaca/schemabrief) · [abbench](https://github.com/cacawaca/abbench) |
| **Дизайн** | [a11ypeek](https://github.com/cacawaca/a11ypeek) · [contrastfix](https://github.com/cacawaca/contrastfix) · [darkgap](https://github.com/cacawaca/darkgap) · [design-direction](https://github.com/cacawaca/design-direction) · [huekit](https://github.com/cacawaca/huekit) · [offgrid](https://github.com/cacawaca/offgrid) · [sloplook](https://github.com/cacawaca/sloplook) · [spriteproof](https://github.com/cacawaca/spriteproof) |
| **Безопасность** | [hiddenink](https://github.com/cacawaca/hiddenink) · [redactpipe](https://github.com/cacawaca/redactpipe) · [skillguard](https://github.com/cacawaca/skillguard) |
| **Код и агенты** | [shiftbook](https://github.com/cacawaca/shiftbook) · [agentsync](https://github.com/cacawaca/agentsync) · [diffdesk](https://github.com/cacawaca/diffdesk) · [envgap](https://github.com/cacawaca/envgap) · [ghostimport](https://github.com/cacawaca/ghostimport) · [handoff](https://github.com/cacawaca/handoff) · [lazyscan](https://github.com/cacawaca/lazyscan) · [realapi](https://github.com/cacawaca/realapi) · [truexit](https://github.com/cacawaca/truexit) · [winwise](https://github.com/cacawaca/winwise) |
| **Разработка ИИ-приложений** | [anytoken](https://github.com/cacawaca/anytoken) · [fakellm](https://github.com/cacawaca/fakellm) · [jsonmend](https://github.com/cacawaca/jsonmend) · [mcpcheck](https://github.com/cacawaca/mcpcheck) · [mdchunk](https://github.com/cacawaca/mdchunk) · [minieval](https://github.com/cacawaca/minieval) · [sturdyfetch](https://github.com/cacawaca/sturdyfetch) |
| **Тексты и данные** | [csvpeek](https://github.com/cacawaca/csvpeek) · [deslop](https://github.com/cacawaca/deslop) · [i18ngap](https://github.com/cacawaca/i18ngap) · [keepaccents](https://github.com/cacawaca/keepaccents) · [readmeproof](https://github.com/cacawaca/readmeproof) · [texttraps](https://github.com/cacawaca/texttraps) · [srtcheck](https://github.com/cacawaca/srtcheck) |
<!-- /family -->

MIT
