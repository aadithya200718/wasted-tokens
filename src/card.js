import { compact, pct, usd } from './report.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A receipt. Holds only totals and tool names, so it is safe to share: no paths, prompts or commands. */
export function toCard(r) {
  const label = (key) => (key.startsWith('mcp__') ? 'MCP tools' : key);
  const merged = new Map();
  r.tools.forEach((t) => {
    const row = merged.get(label(t.key)) || { cost: 0, count: 0 };
    row.cost += t.cost;
    row.count += t.count;
    merged.set(label(t.key), row);
  });
  const rows = [...merged].sort((a, b) => b[1].cost - a[1].cost).slice(0, 5);
  const line = (a, b, cls = '') => `<div class="row ${cls}"><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`;
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wasted Tokens receipt</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:32px 16px;background:#2f4bd8;color:#1b1b1f;font:15px/1.5 Consolas,"SF Mono",Menlo,monospace}
.receipt{width:min(420px,100%);background:#fdfdfb;padding:34px 28px 44px;--z:10px;clip-path:polygon(0 0,100% 0,100% calc(100% - var(--z)),95% 100%,90% calc(100% - var(--z)),85% 100%,80% calc(100% - var(--z)),75% 100%,70% calc(100% - var(--z)),65% 100%,60% calc(100% - var(--z)),55% 100%,50% calc(100% - var(--z)),45% 100%,40% calc(100% - var(--z)),35% 100%,30% calc(100% - var(--z)),25% 100%,20% calc(100% - var(--z)),15% 100%,10% calc(100% - var(--z)),5% 100%,0 calc(100% - var(--z)))}
h1{font:800 22px/1.2 "Segoe UI",system-ui,sans-serif;margin:0}.sub{margin:4px 0 22px}
.big{font:800 clamp(52px,17vw,76px)/1 "Segoe UI",system-ui,sans-serif;letter-spacing:-.05em;margin:0;color:#c4281c;font-variant-numeric:tabular-nums}
.of{margin:6px 0 22px}dl{margin:0;border-top:1px dashed #8a8a92;padding:12px 0}.row{display:flex;justify-content:space-between;gap:16px}dt{overflow-wrap:anywhere}dd{margin:0;white-space:nowrap;font-variant-numeric:tabular-nums}
.total{font-weight:700}footer{border-top:1px dashed #8a8a92;padding-top:14px;font-size:13px}
</style>
<main class="receipt"><h1>Wasted Tokens</h1><p class="sub">${esc(r.from ?? '')} to ${esc(r.to ?? '')}</p>
<p class="big">${esc(usd(r.failed.cost))}</p><p class="of">spent on failed attempts, ${esc(pct(r.failedShare))} of the bill</p>
<dl>${rows.map(([k, v]) => line(`${v.count} x ${k}`, usd(v.cost))).join('') || line('No failed calls', '$0.00')}</dl>
<dl>${line('Failed calls', `${r.failed.calls} of ${r.total.calls}`)}${line('Exact repeats', `${r.repeats.calls} (${usd(r.repeats.cost)})`)}${line('Sessions', r.sessions)}${line('Tokens', compact(r.total.tokens))}</dl>
<dl>${line('TOTAL SPEND', usd(r.total.cost), 'total')}</dl>
<footer>At API list prices. A subscription costs you something else.</footer></main></html>
`;
}
