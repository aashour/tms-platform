@AGENTS.md

# Project conventions
See docs/sdd/INDEX.md (spec), docs/api/ (contracts), docs/notes/progress.md (state).

## Claude Code working agreement
- Scoped rules load from `.claude/rules/`; slice prompts are slash commands in `.claude/commands/`; `/sera-tms:team <goal>` runs the agent team (shared `sera-tms` plugin in `../plugins/sera-tms`: role agents and reviewers, `/team`, `/sera-tms:apply-r5-revision`, guard and format hooks, context7, Azure DevOps and Playwright MCP).
- Superpowers (brainstorm, plan, TDD, verify), ponytail (minimum code), context-mode (large output stays out of context) and mattpocock skills are enabled in `.claude/settings.json`. Run `/setup-matt-pocock-skills` once.
- prompt-master (user-level skill): use it to tighten a prompt before long runs.

- Requirements Revision 5 (12 Oct 2026) is binding: read `plugins/sera-tms/rules/requirements-r5.md` (repo root) before any spec, design or code change. Muamalat is the main task source (Gravitee APIM).

@../plugins/sera-tms/rules/requirements-r5.md
@../plugins/sera-tms/rules/ponytail.md
