# Changelog

## 0.3.0

**Breaking: this release targets OpenSpec 2.x.** Projects on OpenSpec 1.x must upgrade the CLI and run
`openspec update`. The upgrade steps are in the README under "Upgrading from OpenSpec 1.x".

### Changed

- **OpenSpec 2.x is required.** The installer warns when the `openspec` on PATH is missing or is 1.x.
  The OpenSpec CLI needs Node.js 22.20 or later; the installer itself still runs on Node 20 or later.
- **Workflow skills replace `/opsx:*` commands.** Use `/openspec-propose`, `/openspec-apply-change`,
  `/openspec-archive-change` and so on. Claude Code and opencode now use the same names.
- **Bootstrap prompts** check the CLI version and the installed skills. If the skills are missing, they run
  `openspec init --tools <agent> --scope project`. The config step notes that it replaces the file `init` wrote.
- **`openspec init` and `--scope project`.** Without `--scope project`, OpenSpec 2.x installs the skills for every
  project on the machine. The docs and prompts now always pass the flag.
- **`ORCHESTRATION.md`** names the 2.x skills.

### Added

- **Lifecycle gate `ledger-merge-check`** in `openspec/export-reference/config.reference.yaml`. It runs before
  archive (`change.archive.before`, `auto` mode) and is read-only. It fails the archive when a change's business or
  architecture record is missing from its change log or from the living ledger. Projects that already bootstrapped
  must copy the `lifecycle:` block from the reference template.
- **CI workflow** `.github/workflows/validate.yml`. On each pull request it validates the schema and the lifecycle
  block with the OpenSpec 2.x CLI, and runs the installer's checks and smoke tests on Node 20 and 22.
- **Installer warning** for a missing or 1.x OpenSpec CLI, with a smoke test.

### Removed

- **The OpenSpec 1.x skill and command copies** are no longer in the package: `.claude/commands/opsx/`,
  `.claude/skills/openspec-*`, and the opencode command and skill files. OpenSpec 2.x generates the skills.
- **Installer rules** that built the command and skill files for either agent. The build now fails if the
  retired `/opsx:` or `/opsx-` spelling appears in any shipped file.

### Upgrade notes

1. Commit your work. Move any edits you made inside `.claude/skills/openspec-*` into skills with their own names.
2. Run `npm install -g @fission-ai/openspec@latest` and confirm `openspec --version` prints 2.x.
3. In each project, run `openspec update`. Check any command file it keeps (`sync.md` and `bulk-archive.md` in the
   1.x copy) and delete it by hand.
4. Run `npx openspec-sdlc-starter@latest --agent <claude|opencode> --overwrite`, then review `git diff`.
5. Add the `lifecycle:` block from the reference template, then run `openspec lifecycle actions`.

### Known limits

- The CI workflow has not run on GitHub yet. Its schema and lifecycle steps were replayed locally.
- The ledger gate was tested against the reference template, not against a real project's ledgers.
- `openspec update` keeps command files it considers edited. Those must be removed by hand.
- The OpenSpec CLI reports a note if the global profile lacks the `update` workflow. Run `openspec config profile` to add it.

## 0.2.1 and earlier

Earlier releases (0.1.0, 0.1.1, 0.2.0, 0.2.1) were built against OpenSpec 1.13. See the git tags for their contents.
