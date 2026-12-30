// Turns agent logs into one shape: steps (one model response) that each made zero or more tool calls.
//   step: { agent, session, project, model, time, usage, calls: [{ tool, signature, outcome }] }
//   outcome: ok | failed | declined | unknown
import { createHash } from 'node:crypto';

const hash = (v) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v ?? null)).digest('hex').slice(0, 16);

export function* jsonLines(text) {
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      yield JSON.parse(line);
    } catch { /* a session still being written can end mid-line */ }
  }
}

const DECLINED = /user doesn't want to proceed|tool use was rejected|permission to use .* (has been )?denied|denied by the user/i;
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((b) => b?.text || '').join('\n') : '');

export function parseClaude(text) {
  const steps = new Map();
  const calls = new Map();
  for (const row of jsonLines(text)) {
    const msg = row.message;
    if (row.type === 'assistant' && msg?.usage && msg.model !== '<synthetic>') {
      // One response is logged once per content block, repeating its usage. Key by id so it counts once.
      const id = `${msg.id || row.uuid}|${row.requestId || ''}`;
      const u = msg.usage;
      const oneHour = u.cache_creation?.ephemeral_1h_input_tokens || 0;
      const usage = {
        input: u.input_tokens || 0,
        output: u.output_tokens || 0,
        cacheRead: u.cache_read_input_tokens || 0,
        cacheWrite: Math.max(0, (u.cache_creation_input_tokens || 0) - oneHour),
        cacheWrite1h: oneHour,
      };
      let step = steps.get(id);
      if (!step) steps.set(id, step = { id, agent: 'Claude Code', session: row.sessionId, project: row.cwd, model: msg.model, time: Date.parse(row.timestamp), usage, calls: [] });
      else if (usage.output >= step.usage.output) step.usage = usage;
      for (const block of Array.isArray(msg.content) ? msg.content : []) {
        if (block.type !== 'tool_use' || calls.has(block.id)) continue;
        const call = { tool: block.name, signature: hash([block.name, block.input]), outcome: 'unknown' };
        calls.set(block.id, call);
        step.calls.push(call);
      }
    } else if (row.type === 'user' && Array.isArray(msg?.content)) {
      for (const block of msg.content) {
        const call = block.type === 'tool_result' && calls.get(block.tool_use_id);
        if (!call) continue;
        if (!block.is_error) call.outcome = 'ok';
        else call.outcome = DECLINED.test(textOf(block.content).slice(0, 600)) ? 'declined' : 'failed';
      }
    }
  }
  return [...steps.values()];
}

/** Only an explicit exit code or success flag counts. Text that merely mentions an error does not. */
export function codexOutcome(output) {
  let value = output;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      const code = value.match(/(?:Process exited with code|Exit code:)\s*(-?\d+)/);
      return code ? (code[1] === '0' ? 'ok' : 'failed') : 'unknown';
    }
  }
  const code = value?.metadata?.exit_code ?? value?.exit_code;
  if (typeof code === 'number') return code === 0 ? 'ok' : 'failed';
  if (typeof value?.success === 'boolean') return value.success ? 'ok' : 'failed';
  return Array.isArray(value) && textOf(value) ? codexOutcome(textOf(value)) : 'unknown';
}

export function parseCodex(text) {
  const steps = [];
  const calls = new Map();
  let session, project, model;
  let pending = [];
  let lastTotal = null;
  for (const row of jsonLines(text)) {
    const p = row.payload || {};
    if (row.type === 'session_meta') {
      session = p.id;
      project = p.cwd;
    } else if (row.type === 'turn_context') {
      model = p.model || model;
      project = p.cwd || project;
    } else if (p.type === 'function_call' || p.type === 'custom_tool_call') {
      const call = { tool: p.name, signature: hash([p.name, p.arguments ?? p.input]), outcome: 'unknown' };
      calls.set(p.call_id, call);
      pending.push(call);
    } else if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output') {
      const call = calls.get(p.call_id);
      if (call) call.outcome = codexOutcome(p.output);
    } else if (p.type === 'token_count' && p.info?.last_token_usage) {
      // The same count can be re-emitted; the running total only moves when tokens were really used.
      const total = JSON.stringify(p.info.total_token_usage);
      if (total && total === lastTotal) continue;
      lastTotal = total;
      const u = p.info.last_token_usage;
      const cached = u.cached_input_tokens || 0;
      steps.push({
        id: `${session}|${steps.length}`, agent: 'Codex', session, project, model, time: Date.parse(row.timestamp), calls: pending,
        usage: { input: Math.max(0, (u.input_tokens || 0) - cached), output: u.output_tokens || 0, cacheRead: cached, cacheWrite: 0, cacheWrite1h: 0 },
      });
      pending = [];
    }
  }
  return steps;
}
