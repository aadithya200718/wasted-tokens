import { costOf, priceFor, tokensOf } from './cost.js';

const bump = (map, key, add) => {
  const row = map.get(key) || { key, cost: 0, tokens: 0, count: 0 };
  row.cost += add.cost;
  row.tokens += add.tokens;
  row.count += add.count ?? 1;
  map.set(key, row);
};

/**
 * A step's cost is split evenly over its tool calls; the share of failed calls is counted as failed spend.
 * A failed call that repeats an earlier failure exactly, in the same session, is also a "repeat".
 */
export function summarize(steps, { since = 0, models } = {}) {
  const total = { cost: 0, tokens: 0, steps: 0, calls: 0 };
  const failed = { cost: 0, tokens: 0, calls: 0 };
  const repeats = { cost: 0, tokens: 0, calls: 0 };
  const byTool = new Map();
  const byModel = new Map();
  const byAgent = new Map();
  const unpriced = new Map();
  const sessions = new Map();
  const seenFailures = new Set();
  const seenSteps = new Set();
  let declined = 0;
  let unknown = 0;
  let from = Infinity;
  let to = 0;

  for (const step of [...steps].sort((a, b) => a.time - b.time)) {
    // Resumed sessions copy earlier history into a new file.
    if (step.time < since || seenSteps.has(step.id)) continue;
    seenSteps.add(step.id);
    const price = priceFor(step.model, models);
    const cost = costOf(step.usage, price);
    const tokens = tokensOf(step.usage);
    if (!price && tokens) unpriced.set(step.model || 'unknown', (unpriced.get(step.model || 'unknown') || 0) + tokens);
    total.cost += cost;
    total.tokens += tokens;
    total.steps++;
    total.calls += step.calls.length;
    from = Math.min(from, step.time);
    to = Math.max(to, step.time);
    const session = sessions.get(step.session) || { cost: 0, failedCost: 0, failedCalls: 0 };
    session.cost += cost;
    sessions.set(step.session, session);
    const share = { cost: cost / (step.calls.length || 1), tokens: tokens / (step.calls.length || 1) };
    let failedHere = 0;
    for (const call of step.calls) {
      if (call.outcome === 'declined') declined++;
      if (call.outcome === 'unknown') unknown++;
      if (call.outcome !== 'failed') continue;
      failedHere++;
      bump(byTool, call.tool, share);
      const key = `${step.session}|${call.signature}`;
      if (seenFailures.has(key)) {
        repeats.cost += share.cost;
        repeats.tokens += share.tokens;
        repeats.calls++;
      }
      seenFailures.add(key);
    }
    failed.cost += share.cost * failedHere;
    failed.tokens += share.tokens * failedHere;
    failed.calls += failedHere;
    session.failedCost += share.cost * failedHere;
    session.failedCalls += failedHere;
    for (const [map, key] of [[byModel, step.model || 'unknown'], [byAgent, step.agent]]) {
      const row = map.get(key) || { key, cost: 0, failedCost: 0, calls: 0, failedCalls: 0 };
      row.cost += cost;
      row.failedCost += share.cost * failedHere;
      row.calls += step.calls.length;
      row.failedCalls += failedHere;
      map.set(key, row);
    }
  }
  const byCost = (key) => (a, b) => b[key] - a[key];
  const worst = [...sessions.values()].sort(byCost('failedCost'))[0];
  return {
    from: total.steps ? new Date(from).toISOString().slice(0, 10) : null,
    to: total.steps ? new Date(to).toISOString().slice(0, 10) : null,
    sessions: sessions.size,
    total, failed, repeats, declined, unknown,
    failedShare: total.cost ? failed.cost / total.cost : 0,
    failRate: total.calls ? failed.calls / total.calls : 0,
    worstSession: worst?.failedCalls ? worst : null,
    tools: [...byTool.values()].sort(byCost('cost')),
    models: [...byModel.values()].sort(byCost('cost')),
    agents: [...byAgent.values()].sort(byCost('cost')),
    unpriced: [...unpriced].map(([model, tokens]) => ({ model, tokens })),
  };
}

export const usd = (n) => (n > 0 && n < 0.01 ? '<$0.01' : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export const pct = (n) => `${(n * 100).toFixed(1)}%`;
export const compact = (n) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

export function toText(r) {
  if (!r.total.steps) return 'No agent activity found for this period.';
  const w = Math.max(12, ...r.tools.slice(0, 6).map((t) => t.key.length)) + 2;
  const lines = [
    `Failed attempts cost you ${usd(r.failed.cost)} of ${usd(r.total.cost)} (${pct(r.failedShare)})`,
    `${r.from} to ${r.to}, ${r.sessions} sessions, API-equivalent prices`, '',
    `Failed tool calls    ${r.failed.calls} of ${r.total.calls} (${pct(r.failRate)})`,
    `Exact repeats        ${r.repeats.calls} (${usd(r.repeats.cost)})`,
    `You declined         ${r.declined} (not counted as failures)`,
  ];
  if (r.worstSession) lines.push(`Worst session        ${usd(r.worstSession.failedCost)} over ${r.worstSession.failedCalls} failures`);
  if (r.tools.length) {
    lines.push('', 'Where it went');
    r.tools.slice(0, 6).forEach((t) => lines.push(`  ${t.key.padEnd(w)}${usd(t.cost).padStart(10)}  ${t.count} failed`));
  }
  if (r.unknown) lines.push('', `${r.unknown} calls had no recorded outcome and are not counted as failures.`);
  if (r.unpriced.length) lines.push('', `No price for: ${r.unpriced.map((u) => `${u.model} (${compact(u.tokens)} tokens)`).join(', ')}. Their cost is left out; add one with --prices.`);
  return lines.join('\n');
}
