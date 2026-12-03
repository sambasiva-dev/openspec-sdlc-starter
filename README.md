# openspec-sdlc-starter

`openspec-sdlc-starter` sets up the OpenSpec `sdlc-workflow` in a repository. It installs the workflow schema,
the agent bindings for the coding agent you use, and a bootstrap prompt that configures the project for you.

You can use it with either:

- **Claude Code**, or
- **opencode**

Pick one in [Step 1](#step-1-choose-your-coding-agent). The rest of the steps depend on that choice.

## Step 1: Choose your coding agent

| You use | Install with | Commands look like |
| :-- | :-- | :-- |
| Claude Code | `--agent claude` (the default) | `/opsx:apply` |
| opencode | `--agent opencode` | `/opsx-apply` |

Both agents run the same workflow. The only differences are the command spelling and the code reviewer
models, which opencode lets you choose.

## Step 2: Install the prerequisites

You need these on every machine:

1. **Node.js 20 or later**, with npm.
2. **The OpenSpec CLI** on your PATH:
   ```sh
   npm install -g @fission-ai/openspec
   openspec --version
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
# 1. Create the OpenSpec folder with Claude Code bindings
openspec init --tools claude

# 2. Install the workflow (run it with npx, or install it globally with npm install -g openspec-sdlc-starter)
npx openspec-sdlc-starter@latest --agent claude --bootstrap greenfield
```

Then:

1. Open Claude Code at the repository root.
2. Paste the contents of `openspec/bootstrap/greenfield.md` (or `brownfield.md`). The bootstrap asks you
   questions, then writes `openspec/config.yaml`.
3. Restart Claude Code. Agent bindings load at session start.

### Option B: opencode

```sh
# 1. Create the OpenSpec folder with opencode bindings
openspec init --tools opencode

# 2. Install the workflow. The installer then asks which model the code reviewers should use.
npx openspec-sdlc-starter@latest --agent opencode --bootstrap greenfield
```

Then:

1. Open opencode at the repository root.
2. Paste the contents of `openspec/bootstrap/greenfield.md` (or `brownfield.md`). The bootstrap asks you
   questions, then writes `openspec/config.yaml`.
3. Restart opencode so it loads the new agents, commands and skills.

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

| Stage | Claude Code | opencode | What it does |
| :-- | :-- | :-- | :-- |
| Explore | `/opsx:explore` | `/opsx-explore` | Think through an idea and read the code. It writes nothing. |
| Create all artifacts | `/opsx:ff` | `/opsx-ff` | Create the change and generate every artifact in one go. |
| Create step by step | `/opsx:new`, `/opsx:continue` | `/opsx-new`, `/opsx-continue` | Create the artifacts one at a time, so you can review each one. |
| Implement | `/opsx:apply` | `/opsx-apply` | Implement the change's tasks. |
| Verify | `/opsx:verify` | `/opsx-verify` | Check the implementation against the artifacts before archiving. |
| Archive | `/opsx:archive` | `/opsx-archive` | Finish the change and merge its specs into the main specs. |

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
| `.claude/commands/opsx/` | `.opencode/commands/opsx-*.md` |
| `.claude/skills/openspec-*` | `.opencode/skills/openspec-*` |

The opencode files are generated from the same sources as the Claude files, so both agents follow the same workflow.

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

## License

Apache License 2.0. See [LICENSE](LICENSE).

## Contributors

- [sambasiva-dev](https://github.com/sambasiva-dev)
