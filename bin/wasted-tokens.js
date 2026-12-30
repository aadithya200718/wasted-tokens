#!/usr/bin/env node
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { PRICE_LIST } from '../src/cost.js';
import { parseClaude, parseCodex } from '../src/parse.js';
import { summarize, toText } from '../src/report.js';
import { toCard } from '../src/card.js';

const HELP = `wasted-tokens [options]

  -d, --days <n>          Look back n days (default: 30, 0 for everything)
      --card <file>       Write a shareable HTML receipt
      --json              Print the full report as JSON
      --prices <file>     JSON of extra prices, USD per million tokens:
                          { "my-model": { "input": 1, "output": 5 } }
      --claude-dir <dir>  Default: $CLAUDE_CONFIG_DIR or ~/.claude
      --codex-dir <dir>   Default: $CODEX_HOME or ~/.codex
  -h, --help`;

async function logs(dir) {
  try {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true });
    return entries.filter((e) => e.isFile() && e.name.endsWith('.jsonl')).map((e) => join(e.parentPath, e.name));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

try {
  const { values } = parseArgs({
    options: {
      days: { type: 'string', short: 'd', default: '30' },
      card: { type: 'string' },
      json: { type: 'boolean', default: false },
      prices: { type: 'string' },
      'claude-dir': { type: 'string', default: process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude') },
      'codex-dir': { type: 'string', default: process.env.CODEX_HOME || join(homedir(), '.codex') },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) {
    console.log(HELP);
    process.exit(0);
  }
  const days = Number(values.days);
  if (!Number.isFinite(days) || days < 0) throw new Error('--days must be zero or more.');
  const models = { ...PRICE_LIST.models };
  if (values.prices) {
    for (const [name, p] of Object.entries(JSON.parse(await readFile(values.prices, 'utf8')))) {
      if (!Number.isFinite(p.input) || !Number.isFinite(p.output)) throw new Error(`Price for ${name} needs input and output.`);
      models[name] = { cacheRead: p.input, cacheWrite: p.input, cacheWrite1h: p.cacheWrite ?? p.input, ...p };
    }
  }
  const sources = [
    [join(values['claude-dir'], 'projects'), parseClaude],
    [join(values['codex-dir'], 'sessions'), parseCodex],
  ];
  const steps = [];
  let files = 0;
  for (const [dir, parse] of sources) {
    for (const file of await logs(dir)) {
      files++;
      for (const step of parse(await readFile(file, 'utf8'))) steps.push(step);
    }
  }
  if (!files) throw new Error('No Claude Code or Codex logs found. Point to them with --claude-dir or --codex-dir.');
  const report = summarize(steps, { since: days ? Date.now() - days * 864e5 : 0, models });
  console.log(values.json ? JSON.stringify(report, null, 2) : toText(report));
  if (values.card) {
    await writeFile(values.card, toCard(report));
    console.error(`\nWrote ${resolve(values.card)}`);
  }
} catch (error) {
  console.error(`wasted-tokens: ${error.message}`);
  process.exitCode = 1;
}
