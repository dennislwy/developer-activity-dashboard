# How I like to work

## Subagents

Use subagents for broad searches and for independent work that can run in parallel, so file dumps stay out of the main context. Give each one a single task. For a lookup where you already know the file, search directly. Opus for planning and review, Sonnet for implementation and docs, Haiku for exploration, web search and small config edits.

When several agents edit one working tree at the same time:

- Give each agent a list of the files it owns. Two agents never own the same file. A shared test file goes to one agent only.
- When a change crosses an ownership line (server and UI, code and docs), write the contract in each prompt before the agents start: header and field names, status codes, exact error text.
- An agent does not run commands that change git state (`stash`, `checkout`, `reset`, `commit`) or that publish (push, deploy, image build or push).
- Code agents do not edit docs. They list the behaviour changes in their last message. One docs agent writes the docs after the code is final.
- A reviewer agent gets the diff, not the intent of each fix. It only reads. Fix its findings in the main session, then run the tests again.
- After the agents return, the main session runs the full test suite and the build itself. It also checks each cheap claim (a pinned version, a "tests pass" line) before it reports it.

## Learn from corrections

After I correct you, add the pattern to `tasks/lessons.md`. At the start of a session, review the lessons relevant to the project.

Keep each lesson to three lines or fewer:

- Group lessons by topic (`##`). Each lesson is a `###` whose heading is the rule itself, with the pass and date at the end.
- Below the heading, write one line on what happened. Name the file or the number that makes it recognisable. Do not quote my prompt.
- End with `Rule:` and a pointer to where the rule lives (`CLAUDE.md`, a `.claude/rules/` file, or a skill). Do not copy the rule into the lesson.
- If a correction teaches the same thing as an existing lesson, merge it into that lesson. Do not add a second one.
- If there is no reusable rule, it is not a lesson. Do not add it.
- When a lesson no longer applies, delete it.

## The tasks/ files

`tasks/todo.md` and `tasks/lessons.md` carry state across sessions. Read the file before you write to it. Edit it in place. Do not replace the whole file.

`tasks/todo.md` holds the open work only. Add the plan as checkable items under a heading for the pass. When an item is done, remove it. Put the review of the pass in your final message, not in the file. Git has the history.

## Verify before calling it done

Prove a change works before marking it complete: run the tests, check the logs, and diff behaviour against main when that is relevant. Where there is nothing to run, say what you checked by hand.

## Fix it properly, not elaborately

Find the root cause rather than patching the symptom. IF a fix feels hacky, replace it with the solution you would choose knowing what you now know, but do not over-engineer a simple or obvious fix. Touch only what the change needs.

## Bug reports

When I hand you a bug report, fix it from the logs, errors and failing tests without asking me for guidance you can find yourself. If CI fails on your change, fix that too.

## Code vs Documentation

When a repository’s documentation and its existing code disagree, follow the conventions used in the existing code, and in your final reply point out each inconsistency you found between the documentation and the code.

## Writing

When proving summary or required next actions after you done something, give me a little bit of context, talk in 80% of ASD-STE100 Simplified Technical English

## UI layout proposals

When suggesting UI layout changes or design options, build an interactive HTML visual preview (using the `generative_ui` skill) before asking me to decide. Show each proposed option alongside the current state with realistic sample data and working controls (tabs, search, filters, or toggles), then wait for my choice before editing app code.

## Multilingual README sync

Whenever you edit root `README.md`, regenerate every translated copy under `docs/readme/` in the same pass so they stay in sync:

- `docs/readme/README_CN.md` (简体中文)
- `docs/readme/README_TW.md` (繁體中文)
- `docs/readme/README_JA.md` (日本語)
- `docs/readme/README_KO.md` (한국어)
- `docs/readme/README_MY.md` (Malay)

Preserve structure, badges, code blocks, and commands, adjust relative paths for `docs/readme/` (e.g. `../media/...`, `../../backend/...`, `../../frontend/...`), and keep language switcher links across all three READMEs.
