# Architecture docs

## Source of truth: `*.md`

The `*.md` files are the source of truth. The `*.html` files in `show-me-html/` are generated output. Make every content change in the matching `*.md` file, then regenerate the HTML. Hand edits to an `*.html` file are lost at the next regeneration.

## After you change an `*.md` (except `CLAUDE.md`, `AGENTS.md` and `GEMINI.md`) file

1. Tell the user which `*.md` files changed and which `*.html` files will be regenerated.
2. Ask user to confirm before you continue. Wait for the answer.
3. When the user confirms, use the `show-me-html` skill (https://github.com/soonnick0123/agent-skills) to regenerate each matching `*.html` file from its `*.md` source.

The step is done when every changed `*.md` file has a regenerated `*.html` file, or the user has declined or excluded.

Apply these steps to only architecture-related `*.md` files. 
