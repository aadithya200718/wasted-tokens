import { readFileSync } from 'node:fs';

export const PRICE_LIST = JSON.parse(readFileSync(new URL('./prices.json', import.meta.url), 'utf8'));

/** Exact model name first, then the name without a date suffix or provider prefix. Never guesses a neighbour. */
export function priceFor(model, models = PRICE_LIST.models) {
  if (!model) return null;
  const bare = model.replace(/^.*\//, '').replace(/\[.*\]$/, '');
  return models[bare] || models[bare.replace(/-\d{8}$|-\d{4}-\d{2}-\d{2}$/, '')] || null;
}

export function costOf(usage, price) {
  if (!price) return 0;
  return (usage.input * price.input + usage.output * price.output + usage.cacheRead * price.cacheRead
    + usage.cacheWrite * price.cacheWrite + usage.cacheWrite1h * price.cacheWrite1h) / 1e6;
}

export const tokensOf = (u) => u.input + u.output + u.cacheRead + u.cacheWrite + u.cacheWrite1h;
