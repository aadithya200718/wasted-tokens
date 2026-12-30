import test from 'node:test';
import assert from 'node:assert/strict';
import { codexOutcome, parseClaude, parseCodex } from '../src/parse.js';
import { priceFor } from '../src/cost.js';
import { summarize, toText } from '../src/report.js';
import { toCard } from '../src/card.js';

const models = { m: { input: 1, output: 10, cacheRead: 0.1, cacheWrite: 1.25, cacheWrite1h: 2 } };
const lines = (...rows) => rows.map((r) => JSON.stringify(r)).join('\n');
const reply = (id, output, ...content) => ({
  type: 'assistant', requestId: `r-${id}`, sessionId: 's', cwd: '/secret/project', timestamp: '2026-12-01T00:00:00Z',
  message: { id, model: 'm', content, usage: { input_tokens: 1e6, output_tokens: output } },
});
const use = (id, command) => ({ type: 'tool_use', id, name: 'Bash', input: { command } });
const result = (id, is_error, content = 'x') => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error, content }] } });

test('a response logged once per block is billed once', () => {
  const steps = parseClaude(lines(reply('a', 1, { type: 'text', text: 'hi' }), reply('a', 100000, use('1', 'ls')), result('1', false)));
  assert.equal(steps.length, 1);
  assert.equal(steps[0].usage.output, 100000);
  assert.equal(summarize(steps, { models }).total.cost, 2);
});

test('failed share, exact repeats and declined calls', () => {
  const steps = parseClaude(lines(
    reply('a', 0, use('1', 'npm test'), use('2', 'ls')), result('1', true, 'Exit code 1'), result('2', false),
    reply('b', 0, use('3', 'npm test')), result('3', true, 'Exit code 1'),
    reply('c', 0, use('4', 'rm x')), result('4', true, "The user doesn't want to proceed with this tool use."),
  ));
  const r = summarize(steps, { models });
  assert.equal(r.total.cost, 3);
  assert.equal(r.failed.cost, 1.5);
  assert.deepEqual([r.failed.calls, r.repeats.calls, r.repeats.cost, r.declined], [2, 1, 1, 1]);
});

test('history copied into a resumed session is not counted twice', () => {
  const steps = parseClaude(lines(reply('a', 0)));
  assert.equal(summarize([...steps, ...parseClaude(lines(reply('a', 0)))], { models }).total.steps, 1);
});

test('codex: cached input, re-emitted counts and exit codes', () => {
  const count = { type: 'event_msg', timestamp: '2026-12-01T00:00:00Z', payload: { type: 'token_count', info: { total_token_usage: { total_tokens: 5 }, last_token_usage: { input_tokens: 1000, cached_input_tokens: 900, output_tokens: 10 } } } };
  const steps = parseCodex(lines(
    { type: 'session_meta', payload: { id: 's', cwd: '/x' } }, { type: 'turn_context', payload: { model: 'm' } },
    { type: 'response_item', payload: { type: 'function_call', name: 'shell', arguments: '{}', call_id: 'c' } }, count, count,
    { type: 'response_item', payload: { type: 'function_call_output', call_id: 'c', output: '{"output":"no","metadata":{"exit_code":2}}' } },
  ));
  assert.equal(steps.length, 1);
  assert.deepEqual([steps[0].usage.input, steps[0].usage.cacheRead, steps[0].calls[0].outcome], [100, 900, 'failed']);
  assert.equal(codexOutcome('Process exited with code 0'), 'ok');
  assert.equal(codexOutcome('grep found: error error error'), 'unknown');
});

test('unknown models are reported, never priced by guess', () => {
  assert.equal(priceFor('claude-imaginary-9'), null);
  assert.ok(priceFor('claude-haiku-4-5-20251001'));
  const steps = parseClaude(lines(reply('a', 5)));
  const r = summarize(steps, { models: {} });
  assert.equal(r.total.cost, 0);
  assert.match(toText(r), /No price for: m/);
});

test('the shareable card leaks no paths, commands or MCP server names', () => {
  const step = reply('a', 0, use('1', 'cat /secret/key'), { type: 'tool_use', id: '2', name: 'mcp__acme_payroll__read', input: {} });
  const html = toCard(summarize(parseClaude(lines(step, result('1', true), result('2', true))), { models }));
  assert.doesNotMatch(html, /secret|acme/);
  assert.match(html, /MCP tools/);
});
