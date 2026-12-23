# openspec-sdlc-starter

`openspec-sdlc-starter` sets up the OpenSpec `sdlc-workflow` in a repository. It installs the workflow schema,
the agent bindings for the coding agent you use, and a bootstrap prompt that configures the project for you.

You can use it with either:

- **Claude Code**, or
- **opencode**

Pick one in [Step 1](#step-1-choose-your-coding-agent). The rest of the steps depend on that choice.

## Step 1: Choose your coding agent

| You use | Install with | Workflow skills look like |
| :-- | :-- | :-- |
| Claude Code | `--agent claude` (the default) | `/openspec-apply-change` |
| opencode | `--agent opencode` | `@openspec-apply-change` |

Both agents run the same workflow. The only difference is the code reviewer models, which opencode lets you choose.
This package targets **OpenSpec 2.x**. If you still run OpenSpec 1.x, see [Upgrading from OpenSpec 1.x](#upgrading-from-openspec-1x).

## Step 2: Install the prerequisites

You need these on every machine:

1. **Node.js 22.20 or later**, with npm. The OpenSpec CLI needs it; the installer itself runs on Node 20 or later.
2. **The OpenSpec CLI 2.x** on your PATH:
   ```sh
   npm install -g @fission-ai/openspec@latest
   openspec --version   # must print 2.x
   ```
3. **Your coding agent**, from the list in Step 1:
   - Claude Code: `npm install -g @anthropic-ai/claude-code`
     ([other install methods](https://docs.claude.com/en/docs/claude-code/overview))
   - opencode: see the [opencode docs](https://opencode.ai/docs) for install methods.

## Step 3: Install into your repository

Pick the section for your agent, then pick the bootstrap for your project. Both sections assume
you are in the repository root.

- **New project** (greenfield): use `--bootstrap greenfield`.
- **Existing codebase** (brownfield): use `--bootstrap brownfield`.

### Greenfield or brownfield?

These two words describe the state of the code you are starting from.

- **Greenfield** means a **new project** with little or no code yet. The bootstrap makes the key design
  decisions up front and records them, so the project starts from a clear set of decisions.
- **Brownfield** means an **existing codebase** with code, history and possibly known problems. The bootstrap
  records the system **as it is today**, including what is already broken, so later changes are judged against
  the real starting point and not against an ideal.

Both bootstraps write the same project files, including `openspec/config.yaml`. The difference is whether they
document decisions being made (greenfield) or the current system (brownfield).

**Not sure?** Look at the folder. If it already contains application code, such as `package.json`, `pyproject.toml`,
`go.mod`, `pom.xml`, `Cargo.toml`, `src/`, `app/`, `lib/`, or a `.sln` file, choose brownfield. The installer warns you if you
choose greenfield for a folder that looks like it has code.

### Option A: Claude Code

```sh
# 1. Create the OpenSpec folder and the workflow skills for Claude Code (in this repo, not your home folder)
openspec init --tools claude --scope project

# 2. Install the workflow (run it with npx, or install it globally with npm install -g openspec-sdlc-starter)
npx openspec-sdlc-starter@latest --agent claude --bootstrap greenfield
```

Then:

1. Open Claude Code at the repository root.
2. Paste the contents of `openspec/bootstrap/greenfield.md` (or `brownfield.md`). The bootstrap asks you
   questions, then writes `openspec/config.yaml`.
3. Restart Claude Code. Agent bindings and skills load at session start.

### Option B: opencode

```sh
# 1. Create the OpenSpec folder and the workflow skills for opencode (in this repo, not your home folder)
openspec init --tools opencode --scope project

# 2. Install the workflow. The installer then asks which model the code reviewers should use.
npx openspec-sdlc-starter@latest --agent opencode --bootstrap greenfield
```

Then:

1. Open opencode at the repository root.
2. Paste the contents of `openspec/bootstrap/greenfield.md` (or `brownfield.md`). The bootstrap asks you
   questions, then writes `openspec/config.yaml`.
3. Restart opencode so it loads the new agents and skills.

#### Choosing the code reviewer models (opencode only)

The workflow has two code reviewers:

- `senior-staff-reviewer`: used for the standard review.
- `senior-staff-reviewer-escalated`: used for the escalated review.

In a terminal, the installer asks for each one. Enter a model as `provider/model`, for example
`anthropic/claude-sonnet-5-5` or `openai/gpt-5`. Press Enter to use your session's model. The escalated
reviewer defaults to the standard reviewer's choice.

To choose without the prompt, pass the models as options:

```sh
npx openspec-sdlc-starter@latest --agent opencode --bootstrap greenfield \
  --review-model openai/gpt-5 \
  --escalated-review-model anthropic/claude-opus-5-5
```

Claude Code does not use these options. Its reviewers use the models set in `.claude/agents/`.

### Existing files

The installer never replaces a file that already exists, unless you pass `--overwrite`. It lists every file it
skipped. Project ledgers (`docs/`) are never replaced.

If you already ran `openspec init` and want this package's versions of the agent files, run the installer again
with `--overwrite`.

## Step 4: Build features with the workflow

Once the bootstrap has finished and your agent has restarted, use these commands:

| Stage | Command (Claude Code: type `/`; opencode: type `@`) | What it does |
| :-- | :-- | :-- |
| Explore | `/openspec-explore` | Think through an idea and read the code. It writes nothing. |
| Create all artifacts | `/openspec-ff-change` | Create the change and generate every artifact in one go. |
| Create step by step | `/openspec-new-change`, `/openspec-continue-change` | Create the artifacts one at a time, so you can review each one. |
| Implement | `/openspec-apply-change` | Implement the change's tasks. |
| Verify | `/openspec-verify-change` | Check the implementation against the artifacts before archiving. |
| Archive | `/openspec-archive-change` | Finish the change and merge its specs into the main specs. |

Propose (`/openspec-propose`, create and generate all artifacts in one step) and sync (`/openspec-sync-specs`) are also installed.

In opencode, the skills are not in the `/` menu. Load one by typing `@` and its name in the prompt, for example
`@openspec-explore` or `@openspec-propose add login rate limiting`. Use the same names as in the table above.

### Skipping artifacts

- **Specs:** add `skip_specs: true` to the change's `.openspec.yaml` only when the change alters no observable behavior.
- **Other artifacts** (`e2e-test`, `performance-test`, `business-specification`, `system-architecture`): in the
  proposal's Artifact Plan table, mark the artifact `Exclude` and give a one-line reason. The workflow then writes
  no file for it. When unsure, mark `Include`.

### How a change moves through the workflow

1. **Plan:** `proposal` (what and why), then `specs` (observable behavior), `design`, `test-plan` and `tasks`.
2. **Apply:** implement the tasks, running the tests after each one.
3. **Test and document:** `e2e-test`, `performance-test`, `business-specification` and `system-architecture`.
   These are optional per change. Each one also updates a project-wide file.
4. **Review and cost:** `final-code-review` checks the change before archive. `cost-report` summarizes the cost.
5. **Archive:** the change is closed and its specs are merged into the project's main specs.

For a walkthrough with examples, read
[How the OpenSpec SDLC workflow works](https://www.sambasiva.dev/blog/openspec-sdlc-workflow/). For the artifact
dependencies, templates and cost tool, see the
[schema README](https://github.com/sambasiva-dev/openspec-sdlc-starter/blob/master/openspec/schemas/sdlc-workflow/README.md).

## Options

| Option | Meaning |
| :-- | :-- |
| `--agent <name>` | `claude` (default) or `opencode`. |
| `--bootstrap <kind>` | `greenfield` (new project) or `brownfield` (existing code). Installs only that prompt. Omit to install both. |
| `--target <dir>` | Repository to install into. Default: the current directory. |
| `--review-model <provider/model>` | opencode only. Model for the standard code reviewer. Default: your session's model. |
| `--escalated-review-model <provider/model>` | opencode only. Model for the escalated code reviewer. Default: the `--review-model` value. |
| `--overwrite` | Replace existing framework files. Project ledgers and history are never replaced. |
| `--dry-run` | Print what would happen. Write nothing. |
| `--version`, `--help` | Print the version or the usage. |

## What gets installed

Shared by both agents:

- `openspec/schemas/sdlc-workflow/`: the schema, templates, cost tool and pricing table
- `openspec/roles/` and `openspec/ORCHESTRATION.md`: role definitions and the orchestration procedure
- `openspec/export-reference/config.reference.yaml`: the config template, with `<FILL: ...>` placeholders
- `openspec/bootstrap/`: the bootstrap prompt(s) you chose
- `docs/specification.md`, `docs/design.md`, `docs/history/`: empty project ledgers, created only if missing

Only for the agent you chose:

| `--agent claude` | `--agent opencode` |
| :-- | :-- |
| `.claude/agents/` | `.opencode/agents/` |

The opencode agent files are generated from the same sources as the Claude files, so both agents follow the same workflow.

The workflow skills (`openspec-*`) are not part of this package. `openspec init --scope project` writes them to
`.agents/skills/`. Claude Code reads them through links in `.claude/skills/`, and opencode reads `.agents/skills/` directly.
`openspec update` keeps them current.

## Upgrading from OpenSpec 1.x

Projects set up with the 1.x version of this package need one upgrade. Your specs, changes, `openspec/config.yaml`
and project ledgers are kept. The 1.x command files and skill copies are replaced.

1. **Commit your work first.** Edits you made inside a built-in skill (`.claude/skills/openspec-*`) are replaced by
   the upgrade, so move them to a skill with its own name before you continue.
2. **Upgrade the CLI** and confirm it: `npm install -g @fission-ai/openspec@latest`, then `openspec --version` prints 2.x.
3. **Run `openspec update`** in the project. It removes the `.claude/commands/opsx/` files and the old skill copies, and
   links the 2.x skills. Preview the changes with `openspec update --dry-run`. If it keeps a command file because the
   file differs from what 1.x generated, move anything you need into a skill, then delete that file by hand. The
   `sync.md` and `bulk-archive.md` files in this repo's 1.x copy are this case.
4. **Refresh the framework files** with this package, which replaces the schema, roles, `ORCHESTRATION.md`, the agent
   bindings and the bootstrap prompts:
   ```sh
   npx openspec-sdlc-starter@latest --agent claude --overwrite
   ```
   Use `--agent opencode` for opencode. Before you commit, review `git diff` and restore any local edits to these files.
   Project ledgers in `docs/` are never replaced.
5. **Add the lifecycle block** if `openspec/config.yaml` lacks one. Copy the `lifecycle:` section from
   `openspec/export-reference/config.reference.yaml` (the template the bootstrap uses). It adds the
   `ledger-merge-check` gate that runs before archive. Then run `openspec lifecycle actions` to confirm it.
6. **Commit, then restart** your agent.

To stay on 1.x for now, pin both: `npm install -g @fission-ai/openspec@1`, and `npx openspec-sdlc-starter@0.2.1` for the
installer. The `openspec update` step above is the only one that changes a 1.x project.

## Maintainers

This README lives at the workspace root. The package folder, `sdlc-installer/`, holds the install code. Its
`payload/`, `manifest.json` and `README.md` are generated from the root sources and are gitignored. Edit the
source, not the generated files. `prepack` runs the build, so `npm pack` and `npm publish` always ship a fresh copy.

```sh
npm run build -- /path/to/sdlc-source-repo   # defaults to the parent folder; pass a path if this folder is moved
npm run check
npm test
npm pack --dry-run
```

`build.mjs` copies only the files in its `MAP` table, tags agent-specific and bootstrap-specific files, derives the
opencode bindings from the Claude sources, stores dot-prefixed paths under safe names, records a sha256 for each
file, and refuses to build if a text file contains an absolute home path or an email address.

`.github/workflows/validate.yml` runs on every pull request. It validates the schema and the lifecycle block of the
config template with the OpenSpec 2.x CLI, then runs the installer's checks and smoke tests on Node 20 and 22.

## License

Apache License 2.0. See [LICENSE](LICENSE).

## Contributors

- [sambasiva-dev](https://github.com/sambasiva-dev)
