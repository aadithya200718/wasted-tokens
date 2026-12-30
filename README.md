# Wasted Tokens

**See what your coding agent's failed attempts cost you.**

<img src="docs/receipt.png" width="420" alt="A receipt with sample numbers: $84.12 spent on failed attempts, 11.8% of the bill">

*Sample numbers.*

```sh
npx github:aadithya200718/wasted-tokens
```

It reads the logs Claude Code and Codex already keep on your computer. No account, no upload, no dependencies.

## Make a receipt to share

```sh
npx github:aadithya200718/wasted-tokens --days 30 --card receipt.html
```

The receipt holds totals and tool names only. Paths, prompts, commands and MCP server names are left out.

## What counts as failed

| Case | Counted? |
|---|---|
| A tool call the log marks as an error, or a command with a non-zero exit code | Yes |
| The same failing call made again in the same session | Yes, and also shown as an exact repeat |
| A call you declined | No, listed separately |
| A call with no recorded outcome | No, listed separately |

One model response can make several tool calls. Its cost is split evenly between them, and the failed share is counted. The cost of recovering afterwards is not included.

Not every failure is waste: a failing test that led to a fix did its job. Read the number as "spent on attempts that failed".

## Options

```
-d, --days <n>          Look back n days (default: 30, 0 for everything)
    --card <file>       Write a shareable HTML receipt
    --json              Print the full report as JSON
    --prices <file>     Add or override prices, USD per million tokens
    --claude-dir <dir>  Default: $CLAUDE_CONFIG_DIR or ~/.claude
    --codex-dir <dir>   Default: $CODEX_HOME or ~/.codex
```

## Accuracy

- Costs use API list prices from [LiteLLM](https://github.com/BerriAI/litellm), saved on 2026-12-30. A subscription costs you something else.
- A model with no known price is named and left out of the total. It is never given a similar model's price.
- Responses that a log repeats are counted once, including history copied into resumed sessions.
- Claude Code support was checked against real logs. Codex support has only been tested on sample logs, so please open an issue if your numbers look off.

## Use it as an agent skill

Copy `skills/wasted-tokens` into your agent's skills folder and ask "where did my tokens go?"

## Development

```sh
npm test
```

MIT licensed.
