// Smoke tests for the CLI. Run with `npm test`. They need the payload, which `pretest` builds from the repo root.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm, readFile, writeFile, chmod } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = path.join(root, 'bin', 'openspec-sdlc-starter.mjs');

function run(args) {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [bin, ...args], (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stdout, stderr }));
      else resolve({ stdout, stderr });
    });
  });
}

async function listFiles(dir, base = dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listFiles(full, base)));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

async function tempTarget() {
  return mkdtemp(path.join(os.tmpdir(), 'sdlc-starter-'));
}

test('--version prints the package version', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const { stdout } = await run(['--version']);
  assert.equal(stdout.trim(), pkg.version);
});

test('an unsupported agent is rejected with exit code 1', async () => {
  const target = await tempTarget();
  try {
    await assert.rejects(run(['--agent', 'cursor', '--target', target]), err => {
      assert.equal(err.code, 1);
      assert.match(err.stderr, /unsupported agent "cursor"/);
      return true;
    });
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('greenfield install writes the schema, Claude bindings and only the greenfield prompt', async () => {
  const target = await tempTarget();
  try {
    await run(['--agent', 'claude', '--bootstrap', 'greenfield', '--target', target]);
    const files = await listFiles(target);
    assert.ok(files.includes('openspec/schemas/sdlc-workflow/schema.yaml'));
    assert.ok(files.includes('.claude/agents/tech-lead.md'));
    assert.ok(files.includes('openspec/bootstrap/greenfield.md'));
    assert.ok(!files.includes('openspec/bootstrap/brownfield.md'));
    assert.ok(files.includes('docs/specification.md'));
    // Skills and slash commands come from `openspec init` (OpenSpec 2.x), never from this package.
    assert.ok(!files.some(f => f.startsWith('.claude/commands/') || f.startsWith('.claude/skills/')));
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('--dry-run writes nothing', async () => {
  const target = await tempTarget();
  try {
    const { stdout } = await run(['--dry-run', '--target', target]);
    assert.match(stdout, /Planning/);
    assert.equal((await listFiles(target)).length, 0);
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('a re-run skips existing files unless --overwrite is given', async () => {
  const target = await tempTarget();
  try {
    await run(['--bootstrap', 'greenfield', '--target', target]);
    const { stdout } = await run(['--bootstrap', 'greenfield', '--target', target]);
    assert.match(stdout, /already exists/);
    assert.doesNotMatch(stdout, /^Created/m);
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('an opencode install writes opencode bindings and no Claude files', async () => {
  const target = await tempTarget();
  try {
    await run(['--agent', 'opencode', '--bootstrap', 'greenfield', '--target', target]);
    const files = await listFiles(target);
    assert.ok(files.includes('openspec/schemas/sdlc-workflow/schema.yaml'));
    assert.ok(files.includes('.opencode/agents/tech-lead.md'));
    assert.ok(files.includes('openspec/bootstrap/greenfield.md'));
    assert.ok(!files.some(f => f.startsWith('.opencode/commands/') || f.startsWith('.opencode/skills/')),
      'no opencode commands or skills: openspec init writes those');
    assert.ok(!files.some(f => f.startsWith('.claude/')), 'no .claude/ files for opencode');
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('a Claude install writes no opencode files', async () => {
  const target = await tempTarget();
  try {
    await run(['--agent', 'claude', '--bootstrap', 'greenfield', '--target', target]);
    const files = await listFiles(target);
    assert.ok(!files.some(f => f.startsWith('.opencode/')), 'no .opencode/ files for claude');
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('opencode agents run as subagents with a permission list and no Claude tool grant', async () => {
  const target = await tempTarget();
  try {
    await run(['--agent', 'opencode', '--bootstrap', 'greenfield', '--target', target]);
    const agent = await readFile(path.join(target, '.opencode/agents/product-engineer.md'), 'utf8');
    assert.match(agent, /^---\n/);
    assert.match(agent, /^mode: subagent$/m);
    assert.match(agent, /^permissions:$/m);
    assert.doesNotMatch(agent, /^tools:/m);
    assert.doesNotMatch(agent, /^model: inherit$/m);
    // The Bash grant is kept as an opencode shell rule, and the default is deny.
    assert.match(agent, /resource: "openspec list\*"/);
    assert.match(agent, /action: "\*"\n\s+resource: "\*"\n\s+effect: deny/);
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('opencode reviewers inherit the session model unless a model is chosen', async () => {
  const target = await tempTarget();
  try {
    await run(['--agent', 'opencode', '--bootstrap', 'greenfield', '--target', target]);
    for (const f of ['senior-staff-reviewer.md', 'senior-staff-reviewer-escalated.md']) {
      const agent = await readFile(path.join(target, '.opencode/agents', f), 'utf8');
      assert.doesNotMatch(agent, /^model:/m, f);
    }
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('--review-model sets the model for both reviewers; escalated follows standard', async () => {
  const target = await tempTarget();
  try {
    await run(['--agent', 'opencode', '--bootstrap', 'greenfield', '--review-model', 'openai/gpt-5', '--target', target]);
    const standard = await readFile(path.join(target, '.opencode/agents/senior-staff-reviewer.md'), 'utf8');
    const escalated = await readFile(path.join(target, '.opencode/agents/senior-staff-reviewer-escalated.md'), 'utf8');
    assert.match(standard, /^mode: subagent\nmodel: openai\/gpt-5\npermissions:$/m);
    assert.match(escalated, /^model: openai\/gpt-5$/m);
    // Authoring agents keep inheriting the session model.
    const techLead = await readFile(path.join(target, '.opencode/agents/tech-lead.md'), 'utf8');
    assert.doesNotMatch(techLead, /^model:/m);
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('--escalated-review-model can differ from the standard reviewer, including a #variant', async () => {
  const target = await tempTarget();
  try {
    await run(['--agent', 'opencode', '--bootstrap', 'greenfield', '--review-model', 'google/gemini-2.5-pro',
      '--escalated-review-model', 'anthropic/claude-opus-5-5#medium', '--target', target]);
    const standard = await readFile(path.join(target, '.opencode/agents/senior-staff-reviewer.md'), 'utf8');
    const escalated = await readFile(path.join(target, '.opencode/agents/senior-staff-reviewer-escalated.md'), 'utf8');
    assert.match(standard, /^model: google\/gemini-2.5-pro$/m);
    assert.match(escalated, /^model: anthropic\/claude-opus-5-5#medium$/m);
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('a review model that is not provider/model is rejected', async () => {
  const target = await tempTarget();
  try {
    await assert.rejects(run(['--agent', 'opencode', '--review-model', 'gpt-5', '--target', target]), err => {
      assert.equal(err.code, 1);
      assert.match(err.stderr, /"gpt-5" is not provider\/model/);
      return true;
    });
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('--review-model is refused for the claude agent', async () => {
  const target = await tempTarget();
  try {
    await assert.rejects(run(['--agent', 'claude', '--review-model', 'openai/gpt-5', '--target', target]), err => {
      assert.equal(err.code, 1);
      assert.match(err.stderr, /applies only to --agent opencode/);
      return true;
    });
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('a kept reviewer file gets a warning instead of a silent model change', async () => {
  const target = await tempTarget();
  try {
    await run(['--agent', 'opencode', '--bootstrap', 'greenfield', '--target', target]);
    const { stdout } = await run(['--agent', 'opencode', '--bootstrap', 'greenfield', '--review-model', 'openai/gpt-5', '--target', target]);
    assert.match(stdout, /kept existing .*senior-staff-reviewer\.md.*was not applied/s);
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('no installed file uses the retired OpenSpec 1.x command spelling', async () => {
  for (const agent of ['claude', 'opencode']) {
    const target = await tempTarget();
    try {
      await run(['--agent', agent, '--target', target]);
      for (const f of await listFiles(target)) {
        if (!/\.(md|yaml|yml|json)$/.test(f)) continue;
        const text = await readFile(path.join(target, f), 'utf8');
        assert.doesNotMatch(text, /\/opsx[:-]/, `${agent}: ${f}`);
      }
    } finally {
      await rm(target, { recursive: true, force: true });
    }
  }
});

test('a 1.x openspec CLI on PATH produces an upgrade warning', async () => {
  const fakeBin = await mkdtemp(path.join(os.tmpdir(), 'fake-openspec-'));
  const target = await tempTarget();
  try {
    const fake = path.join(fakeBin, 'openspec');
    await writeFile(fake, '#!/bin/sh\necho 1.13.0\n');
    await chmod(fake, 0o755);
    const stdout = await new Promise((resolve, reject) => {
      execFile(process.execPath, [bin, '--dry-run', '--target', target],
        { env: { ...process.env, PATH: `${fakeBin}${path.delimiter}${process.env.PATH}` } },
        (err, out) => (err ? reject(err) : resolve(out)));
    });
    assert.match(stdout, /CLI is 1\.13\.0, but this package needs 2\.x/);
  } finally {
    await rm(fakeBin, { recursive: true, force: true });
    await rm(target, { recursive: true, force: true });
  }
});

test('the next steps name the agent the user chose', async () => {
  const { nextSteps } = await import('../lib/install-core.mjs');
  assert.match(nextSteps({ bootstrap: 'greenfield', agent: 'opencode' })[0], /Open opencode at the repo root/);
  assert.match(nextSteps({ bootstrap: 'greenfield', agent: 'opencode' })[1], /Restart opencode/);
  assert.match(nextSteps({ bootstrap: 'greenfield' })[0], /Open Claude Code/);
});
