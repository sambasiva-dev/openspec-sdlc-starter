#!/usr/bin/env node
// Builds payload/ and manifest.json from the sdlc-workflow source tree.
//
//   node build.mjs [sourceRoot]
//
// sourceRoot defaults to the parent folder of this repo (the project that holds openspec/).
// The build copies only the portable files listed in MAP, stores each one under a Pages-safe
// name, records its sha256, and FAILS if a text file contains an absolute home path or an email
// address. Nothing in payload/ is hand-edited.

import { readFile, writeFile, mkdir, readdir, rm, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sourceRoot = path.resolve(process.argv[2] ?? path.join(here, '..'));
const payloadDir = path.join(here, 'payload');
const manifestPath = path.join(here, 'manifest.json');

// policy: 'overwrite' = replaced on install when --overwrite is set (portable framework files)
//         'create'    = written only if missing, never replaced (project ledgers and history)
// agent:  the coding agent a binding belongs to. Untagged files install for every agent.
// toDir:  install the rule's files under this folder instead of their source folder.
// renameTo: maps a file's path inside its rule's dir to its new name (opencode command files).
// transform: rewrites a file's bytes for the agent it is installed for.
const MAP = [
  { dir: 'openspec/schemas/sdlc-workflow', policy: 'overwrite', exclude: /\.DS_Store$/ },
  { dir: 'openspec/roles', policy: 'overwrite' },
  { file: 'openspec/ORCHESTRATION.md', policy: 'overwrite' },
  { dir: '.claude/agents', policy: 'overwrite', agent: 'claude' },
  { dir: '.claude/commands/opsx', policy: 'overwrite', agent: 'claude' },
  { dir: '.claude/skills', policy: 'overwrite', agent: 'claude', include: /^openspec-.*\/SKILL\.md$/ },
  // opencode bindings: the same roles, commands and skills, converted to opencode's file layout.
  { dir: '.claude/agents', toDir: '.opencode/agents', policy: 'overwrite', agent: 'opencode', transform: toOpencodeAgent },
  { dir: '.claude/commands/opsx', toDir: '.opencode/commands', renameTo: name => `opsx-${name}`, policy: 'overwrite', agent: 'opencode', transform: toOpencodeCommand },
  { dir: '.claude/skills', toDir: '.opencode/skills', policy: 'overwrite', agent: 'opencode', include: /^openspec-.*\/SKILL\.md$/, transform: rewriteOpsxInvocations },
  { file: 'openspec/export-reference/config.reference.yaml', policy: 'overwrite' },
  { file: 'bootstrap-prompt-greenfield.md', to: 'openspec/bootstrap/greenfield.md', policy: 'overwrite', bootstrap: 'greenfield' },
  { file: 'bootstrap-prompt-brownfield.md', to: 'openspec/bootstrap/brownfield.md', policy: 'overwrite', bootstrap: 'brownfield' },
  { file: 'docs/specification.md', policy: 'create' },
  { file: 'docs/design.md', policy: 'create' },
  { dir: 'docs/history', policy: 'create' },
  { text: '', to: 'openspec/specs/.gitkeep', policy: 'create' },
  { text: '', to: 'openspec/changes/.gitkeep', policy: 'create' },
];

const TEXT_EXT = /\.(md|yaml|yml|json|py|mjs|js|txt)$/;

// Refuse to publish text that carries a machine path or an email address.
const GUARDS = [
  { re: /\/Users\//, what: 'absolute home path' },
  { re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, what: 'email address' },
];

async function walk(dir, base = dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(full, base)));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out.sort();
}

async function collect() {
  const entries = [];
  for (const rule of MAP) {
    if (rule.text !== undefined) {
      entries.push({ to: rule.to, bytes: Buffer.from(rule.text), policy: rule.policy, agent: rule.agent, bootstrap: rule.bootstrap });
      continue;
    }
    const files = rule.dir
      ? (await walk(path.join(sourceRoot, rule.dir))).map(f => `${rule.dir}/${f}`)
      : [rule.file];
    for (const rel of files) {
      if (rule.exclude && rule.exclude.test(rel)) continue;
      if (rule.include && !rule.include.test(rel.slice(rule.dir.length + 1))) continue;
      const bytes = await readFile(path.join(sourceRoot, rel)).catch(() => null);
      if (bytes === null) throw new Error(`missing source file: ${rel}`);
      const inner = rule.dir ? rel.slice(rule.dir.length + 1) : rel;
      const to = rule.toDir
        ? `${rule.toDir}/${rule.renameTo ? rule.renameTo(inner) : inner}`
        : (rule.to ?? rel);
      const out = rule.transform ? rule.transform(bytes, rel) : bytes;
      entries.push({ to, bytes: out, policy: rule.policy, agent: rule.agent, bootstrap: rule.bootstrap });
    }
  }
  return entries;
}

// ---- opencode conversion -------------------------------------------------------------------
// The Claude files are the source. These functions derive the opencode files from them, so the
// two bindings cannot drift apart. Every mapping that cannot be expressed throws instead of guessing.

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

// Splits a markdown file into its scalar frontmatter fields and its body.
function splitFrontmatter(bytes, rel) {
  const text = bytes.toString('utf8');
  const m = text.match(FRONTMATTER);
  if (!m) throw new Error(`${rel} has no frontmatter`);
  const fields = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-z-]+):\s*(.*)$/);
    if (kv) fields[kv[1]] = kv[2].trim();
  }
  return { fields, body: text.slice(m[0].length) };
}

// Removes one pair of surrounding quotes. JSON.stringify then writes a YAML-safe double-quoted string.
function yamlString(value) {
  const bare = /^".*"$/.test(value) ? value.slice(1, -1) : value;
  return JSON.stringify(bare);
}

// Claude's /opsx:<id> is spelled /opsx-<id> in opencode (OpenSpec's own opencode adapter does the same).
function rewriteOpsxInvocations(bytes) {
  return Buffer.from(bytes.toString('utf8').replace(/\/opsx:([a-z-]+)/g, '/opsx-$1'));
}

function assertNoClaudeInvocation(text, rel) {
  if (/\/opsx:/.test(text)) throw new Error(`${rel} still uses the Claude /opsx: form after conversion`);
}

// Claude's tool grant becomes an ordered opencode permission list: deny everything, then allow the grant.
// Write and Edit both map to opencode's `edit` action, which covers edit, write and patch.
const TOOL_ACTIONS = { Read: 'read', Grep: 'grep', Glob: 'glob', Write: 'edit', Edit: 'edit' };
function opencodePermissions(tools, rel) {
  const rules = [{ action: '*', resource: '*', effect: 'deny' }];
  const granted = new Set();
  const allow = (action, resource) => {
    const key = `${action} ${resource}`;
    if (granted.has(key)) return;
    granted.add(key);
    rules.push({ action, resource, effect: 'allow' });
  };
  for (const tool of tools.split(',').map(t => t.trim()).filter(Boolean)) {
    const bash = tool.match(/^Bash\((.+)\)$/);
    if (bash) {
      // Claude's `Bash(git diff:*)` is a prefix grant; opencode's wildcard `git diff*` is its equivalent.
      allow('shell', bash[1].replace(/:\*$/, '*'));
    } else if (TOOL_ACTIONS[tool]) {
      allow(TOOL_ACTIONS[tool], '*');
    } else {
      throw new Error(`${rel}: no opencode mapping for tool "${tool}"`);
    }
  }
  return rules;
}

// A Claude agent file becomes a subagent: same name (from the file path), same body, opencode frontmatter.
// No model line: opencode agents use the session's model unless the installer is told otherwise.
// Claude model ids mean nothing to other providers, so the model is chosen at install time
// (see renderReviewModels in lib/install-core.mjs). Claude's `model` and `effort` fields are not carried over.
function toOpencodeAgent(bytes, rel) {
  const { fields, body } = splitFrontmatter(bytes, rel);
  for (const key of ['description', 'tools']) {
    if (!fields[key]) throw new Error(`${rel} has no "${key}" field`);
  }
  const lines = [
    '---',
    `description: ${yamlString(fields.description)}`,
    'mode: subagent',
    'permissions:',
    ...opencodePermissions(fields.tools, rel).flatMap(r => [
      `  - action: ${JSON.stringify(r.action)}`,
      `    resource: ${JSON.stringify(r.resource)}`,
      `    effect: ${r.effect}`,
    ]),
    '---',
  ];
  const text = `${lines.join('\n')}\n${body}`;
  assertNoClaudeInvocation(text, rel);
  return Buffer.from(text);
}

// Commands that take arguments get `$ARGUMENTS` after their **Input** block, as OpenSpec's adapter does.
// opencode only passes arguments through an explicit placeholder.
const INPUT_BLOCK = /^\*\*Input\*\*:[^\n]*(?:\n(?!\n)[^\n]*)*/m;
const ARGUMENT_PLACEHOLDER = /\$(?:ARGUMENTS\b|[1-9]\d*\b)/;
const NO_INPUT = /^\*\*Input\*\*:\s*None required\b/im;

function injectArguments(text) {
  if (ARGUMENT_PLACEHOLDER.test(text) || NO_INPUT.test(text)) return text;
  return text.replace(INPUT_BLOCK, block => `${block}\n**Provided arguments**: $ARGUMENTS`);
}

// A Claude command becomes opencode's flat command file: a description and a prompt template.
function toOpencodeCommand(bytes, rel) {
  const { fields, body } = splitFrontmatter(bytes, rel);
  if (!fields.description) throw new Error(`${rel} has no "description" field`);
  const prompt = injectArguments(rewriteOpsxInvocations(Buffer.from(body.trim())).toString('utf8'));
  const text = `---\ndescription: ${yamlString(fields.description)}\n---\n\n${prompt}\n`;
  assertNoClaudeInvocation(text, rel);
  return Buffer.from(text);
}

// Pages may not serve dot-prefixed paths, so payload/ stores ".claude" as "dot-claude" etc.
// The manifest records both: `path` (where the file lands in the repo) and `store` (where it is fetched from).
function storePath(rel) {
  return 'payload/' + rel.split('/').map(seg => (seg.startsWith('.') ? 'dot-' + seg.slice(1) : seg)).join('/');
}

function checkGuards(to, bytes) {
  if (!TEXT_EXT.test(to)) return;
  const text = bytes.toString('utf8');
  for (const { re, what } of GUARDS) {
    const m = text.match(re);
    if (m) {
      const line = text.slice(0, m.index).split('\n').length;
      throw new Error(`${what} "${m[0]}" found in ${to}:${line}. Remove it from the source before building.`);
    }
  }
}

async function main() {
  const entries = await collect();
  await rm(payloadDir, { recursive: true, force: true });
  const files = [];
  for (const e of entries) {
    checkGuards(e.to, e.bytes);
    const store = storePath(e.to);
    const out = path.join(here, store);
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, e.bytes);
    files.push({
      path: e.to,
      store,
      policy: e.policy,
      ...(e.agent ? { agent: e.agent } : {}),
      ...(e.bootstrap ? { bootstrap: e.bootstrap } : {}),
      bytes: e.bytes.length,
      sha256: createHash('sha256').update(e.bytes).digest('hex'),
    });
  }
  const manifest = {
    name: 'sdlc-workflow',
    builtFrom: 'source tree (see build.mjs MAP)',
    fileCount: files.length,
    files,
  };
  // The package README and LICENSE are the workspace-root files, copied so npm ships them with the package.
  await copyFile(path.join(sourceRoot, 'README.md'), path.join(here, 'README.md'));
  await copyFile(path.join(sourceRoot, 'LICENSE'), path.join(here, 'LICENSE'));
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`built ${files.length} files into payload/ and manifest.json from ${sourceRoot}`);
}

main().catch(err => {
  console.error(`build failed: ${err.message}`);
  process.exit(1);
});
