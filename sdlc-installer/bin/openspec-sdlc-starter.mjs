#!/usr/bin/env node
// openspec-sdlc-starter: install the OpenSpec sdlc-workflow schema and the bindings of a coding agent into a repo.
//
//   npm install openspec-sdlc-starter
//   npx openspec-sdlc-starter --agent claude --bootstrap greenfield
//   npx openspec-sdlc-starter --agent opencode --bootstrap greenfield
//
// Options
//   --agent <name>        coding agent to install bindings for: "claude" (default) or "opencode".
//   --bootstrap <kind>    "greenfield" (new project) or "brownfield" (existing code). Installs only that
//                         bootstrap prompt. Omit to install both.
//   --target <dir>        repository to install into (default: current directory).
//   --review-model <p/m>  opencode only: model for the standard code reviewer, as provider/model.
//   --escalated-review-model <p/m>
//                         opencode only: model for the escalated code reviewer. Defaults to --review-model.
//                         With neither flag in a terminal, the installer asks. Without a terminal, the
//                         reviewers use the session's model.
//   --overwrite           replace existing framework files. Project ledgers and history are never replaced.
//   --dry-run             print what would happen and write nothing.
//   --help, --version

import { readFile, mkdir, writeFile, access, stat, readdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { AGENT_NAMES, REVIEW_BINDINGS, install, nextSteps, renderReviewModels, selectFiles, validModelId } from '../lib/install-core.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(here, '..');
const AGENTS = Object.keys(AGENT_NAMES);
const BOOTSTRAPS = ['greenfield', 'brownfield'];

const USAGE = `usage: openspec-sdlc-starter [--agent claude|opencode] [--bootstrap greenfield|brownfield]
                              [--target <dir>] [--overwrite] [--dry-run]

  --agent <name>        coding agent: claude (default) or opencode
  --bootstrap <kind>    greenfield (new project) or brownfield (existing code); omit to install both prompts
  --target <dir>        repository to install into (default: current directory)
  --overwrite           replace existing framework files; project ledgers are never replaced
  --review-model <p/m>  opencode: model for the standard code reviewer, as provider/model
  --escalated-review-model <p/m>
                        opencode: model for the escalated code reviewer (default: --review-model)
  --dry-run             show what would happen, write nothing
  --version, --help`;

function parseArgs(argv) {
  const opts = {
    agent: 'claude', bootstrap: null, target: null, overwrite: false, dryRun: false, help: false, version: false,
    reviewModel: null, escalatedModel: null, errors: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) { opts.errors.push(`${a} needs a value`); return null; }
      i++;
      return v;
    };
    switch (a) {
      case '--agent': opts.agent = value(); break;
      case '--bootstrap': opts.bootstrap = value(); break;
      case '--review-model': opts.reviewModel = value(); break;
      case '--escalated-review-model': opts.escalatedModel = value(); break;
      case '--target': opts.target = value(); break;
      case '--overwrite': opts.overwrite = true; break;
      case '--dry-run': opts.dryRun = true; break;
      case '--help': case '-h': opts.help = true; break;
      case '--version': case '-v': opts.version = true; break;
      default:
        if (a.startsWith('--')) opts.errors.push(`unknown option: ${a}`);
        else if (!opts.target) opts.target = a;
        else opts.errors.push(`unexpected argument: ${a}`);
    }
  }
  if (opts.agent && !AGENTS.includes(opts.agent)) {
    opts.errors.push(`unsupported agent "${opts.agent}". Supported: ${AGENTS.join(', ')}`);
  }
  if (opts.bootstrap && !BOOTSTRAPS.includes(opts.bootstrap)) {
    opts.errors.push(`unsupported bootstrap "${opts.bootstrap}". Use: ${BOOTSTRAPS.join(' or ')}`);
  }
  for (const [flag, id] of [['--review-model', opts.reviewModel], ['--escalated-review-model', opts.escalatedModel]]) {
    if (id === null) continue;
    if (opts.agent !== 'opencode') opts.errors.push(`${flag} applies only to --agent opencode`);
    else if (!validModelId(id)) opts.errors.push(`${flag} "${id}" is not provider/model, for example anthropic/claude-sonnet-5-5`);
  }
  return opts;
}

// Asks for a reviewer model. Enter keeps the default, which is the session's model (or the standard reviewer's).
async function askModel(rl, question) {
  for (;;) {
    const answer = (await rl.question(question)).trim();
    if (!answer) return null;
    if (validModelId(answer)) return answer;
    console.log(`  "${answer}" is not provider/model, for example anthropic/claude-sonnet-5-5. Try again, or press Enter to skip.`);
  }
}

// Only asks when the user is at a terminal and did not already say which models to use.
async function chooseReviewModels(opts) {
  if (opts.agent !== 'opencode') return { standard: null, escalated: null };
  let standard = opts.reviewModel;
  let escalated = opts.escalatedModel;
  const interactive = process.stdin.isTTY && process.stdout.isTTY;
  if (interactive && standard === null && escalated === null) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      console.log('\nCode reviewers (opencode). Enter as provider/model, for example anthropic/claude-sonnet-5-5 or openai/gpt-5.');
      standard = await askModel(rl, 'Model for the standard reviewer (senior-staff-reviewer), Enter for the session model: ');
      escalated = await askModel(rl, `Model for the escalated reviewer (senior-staff-reviewer-escalated), Enter for ${standard ?? 'the session model'}: `);
    } finally {
      rl.close();
    }
  }
  return { standard, escalated: escalated ?? standard };
}

const source = {
  manifest: async () => JSON.parse(await readFile(path.join(packageRoot, 'manifest.json'), 'utf8')),
  read: async entry => new Uint8Array(await readFile(path.join(packageRoot, entry.store))),
};

function fsWriter(root) {
  return {
    exists: async rel => {
      try { await access(path.join(root, rel)); return true; } catch { return false; }
    },
    write: async (rel, bytes) => {
      const full = path.join(root, rel);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, bytes);
    },
  };
}

// Resolves to the CLI's version ("2.3.0"), "unknown" if it runs but prints no version, or null if it is not on PATH.
function openSpecCliVersion() {
  return new Promise(resolve => {
    execFile('openspec', ['--version'], (err, stdout) => {
      if (err) return resolve(null);
      const m = String(stdout).match(/\d+\.\d+\.\d+/);
      resolve(m ? m[0] : 'unknown');
    });
  });
}

// Markers that suggest the folder already holds application code.
const CODE_MARKERS = ['package.json', 'pyproject.toml', 'go.mod', 'pom.xml', 'Cargo.toml', 'src', 'app', 'lib'];

async function looksLikeExistingCode(target) {
  const entries = await readdir(target).catch(() => []);
  return entries.some(e => CODE_MARKERS.includes(e) || e.endsWith('.sln'));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { console.log(USAGE); return 0; }
  if (opts.version) {
    const pkg = JSON.parse(await readFile(path.join(packageRoot, 'package.json'), 'utf8'));
    console.log(pkg.version);
    return 0;
  }
  if (opts.errors.length) {
    opts.errors.forEach(e => console.error(`error: ${e}`));
    console.error(USAGE);
    return 1;
  }

  const target = path.resolve(opts.target ?? process.cwd());
  const s = await stat(target).catch(() => null);
  if (!s || !s.isDirectory()) {
    console.error(`error: target is not a directory: ${target}`);
    return 1;
  }

  const warnings = [];
  const cliVersion = await openSpecCliVersion();
  if (cliVersion === null) {
    warnings.push('the `openspec` CLI was not found on PATH. Install OpenSpec 2.x before running the bootstrap: npm install -g @fission-ai/openspec@latest');
  } else if (cliVersion !== 'unknown' && Number(cliVersion.split('.')[0]) < 2) {
    warnings.push(`the \`openspec\` CLI is ${cliVersion}, but this package needs 2.x. Upgrade: npm install -g @fission-ai/openspec@latest`);
  }
  if (opts.bootstrap === 'greenfield' && (await looksLikeExistingCode(target))) {
    warnings.push('this folder already contains code (package.json, src/, a solution file, ...). If so, use --bootstrap brownfield.');
  }

  const filtered = {
    manifest: async () => selectFiles(await source.manifest(), { agent: opts.agent, bootstrap: opts.bootstrap }),
    read: source.read,
  };

  const models = await chooseReviewModels(opts);
  console.log(`${opts.dryRun ? 'Planning' : 'Installing'} openspec-sdlc-starter (agent: ${opts.agent}, bootstrap: ${opts.bootstrap ?? 'both'})`);
  console.log(`target: ${target}`);
  const summary = await install({
    source: filtered,
    writer: fsWriter(target),
    overwrite: opts.overwrite,
    dryRun: opts.dryRun,
    render: opts.agent === 'opencode' ? renderReviewModels(models) : null,
    log: msg => console.log(`  ${msg}`),
  });

  if (opts.agent === 'opencode') {
    const label = m => m ?? "the session's model";
    console.log(`\nCode reviewers: standard ${label(models.standard)}, escalated ${label(models.escalated)}`);
    const kept = Object.keys(REVIEW_BINDINGS).filter(p => summary.skipped.some(s => s.path === p));
    if ((models.standard || models.escalated) && kept.length) {
      warnings.push(`kept existing ${kept.join(', ')}, so the chosen reviewer model was not applied. Edit the \`model:\` line there, or re-run with --overwrite.`);
    }
  }

  const list = (title, items, fmt = x => x) => {
    if (!items.length) return;
    console.log(`\n${title} (${items.length}):`);
    for (const i of items) console.log(`  - ${fmt(i)}`);
  };
  list('Created', summary.created);
  list('Overwritten', summary.overwritten);
  list('Skipped', summary.skipped, x => `${x.path}: ${x.reason}`);

  if (warnings.length) {
    console.log('\nWarnings:');
    for (const w of warnings) console.log(`  - ${w}`);
  }
  if (!opts.dryRun) {
    console.log('\nNext steps:');
    nextSteps({ bootstrap: opts.bootstrap, agent: opts.agent }).forEach((step, i) => console.log(`  ${i + 1}. ${step}`));
  }
  return 0;
}

main().then(code => { process.exitCode = code; }).catch(err => {
  console.error(`error: ${err.message}`);
  process.exitCode = 1;
});
