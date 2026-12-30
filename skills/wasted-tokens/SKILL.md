---
name: wasted-tokens
description: Report what failed coding-agent attempts cost, from local Claude Code and Codex logs. Use when the user asks where their tokens or money went, why usage is high, or how to waste less.
---

# Wasted Tokens

1. Run `npx github:aadithya200718/wasted-tokens --json --days 30`. It reads logs locally and sends nothing anywhere.
2. Lead with failed spend, total spend and the share between them.
3. Name the one or two tools that cost the most, and suggest one concrete change for each. For repeated failures, suggest a note in CLAUDE.md or AGENTS.md.
4. Say that prices are API list prices, so a subscription user did not pay this amount.
5. If `unpriced` is not empty, say which models are missing from the total.

Do not call every failure waste. A failing test that led to a fix did its job.
