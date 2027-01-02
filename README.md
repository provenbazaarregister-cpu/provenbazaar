# provenbazaar

Do you build an MCP server? See what an agent gets from it, and what you should mend. Do you use some? See which are up, whose tools changed since you allowed them, and how much of your agent's context they take up. And before your agent uses a service it does not know: is there one that does this, does it work now, and does it still ask to be paid at the same address and price?

[Proven Bazaar](https://provenbazaar.com) is a free directory of MCP servers and pay-per-use (x402) APIs. It checks them itself and publishes what it saw. This package asks it, from the command line or from your program. No key, no account, no dependencies. Node 18.3 or later.

## Test a server that you build

```
npx provenbazaar test https://example.com/mcp
```

It asks the server the way an agent does, at this moment, and says what came of it (an example, with a made-up server):

```
TO MEND: It answers without an account, and programs built with the official TypeScript SDK cannot use it.
"Acme Notes" 2.1.0, 5 tools, about 800 tokens of an agent's context

To mend:
  - Inputs without a valid schema. export: inputSchema.type is missing, and has to be "object". ...

Could be better:
  - Tools without a description. export: an agent chooses a tool by its description. Say what it does, and when to use it.
  - Tools that do not say whether they change something. 2 of 5 tools have neither readOnlyHint nor destructiveHint in their annotations. ...

Fine: It opens a conversation; It tells newer clients that it speaks the older protocol; It shows 5 tools; The list costs an agent about 800 tokens.
```

Any MCP server on the internet, listed at Proven Bazaar or not. Some five to ten labelled requests are sent to it; no tool is called, no key is sent, nothing is paid, and nothing of its answers is kept. At a pay-per-use address (x402) you see whether its payment request can be read and what it asks for. Please test servers that you run or use.

In a build: the exit status is 0 when there is nothing to mend, 4 when there is, and 5 when it was not tested: its host asked the checker to stay away, or refused the request.

```yaml
- run: npx provenbazaar test https://example.com/mcp
```

The same in the browser: https://provenbazaar.com/test

## The servers that you use

```
npx provenbazaar scan
```

It reads the lists of MCP servers that Claude, Cursor, VS Code, Windsurf, Codex and Gemini CLI keep on your computer, or the files you name, and shows for each server what the daily checks of Proven Bazaar saw (an example, with made-up servers):

```
Read:
  ~/.cursor/mcp.json (Cursor): 3 servers

Sent to provenbazaar.com: weather.example.com, notes.example.com, each with three characters worked out from the rest of the address, and nothing else of the file.

1. weather
   https://weather.example.com/mcp
   up, works without an account (checked 2027-01-01, answered 24 of 24 checks in 30 days)
   2026-12-30  TOOLS CHANGED: get_hail (new); get_rain (described in another way)
   its tools take up about 640 tokens of the context
   https://provenbazaar.com/listing/ag_...

2. notes
   https://notes.example.com/mcp
   up, asks for an account or a key (checked 2027-01-01, answered 24 of 24 checks in 30 days)
   https://provenbazaar.com/listing/ag_...

On this computer, nothing to ask: files
```

No address is sent, because an address can hold a key, and not only behind a question mark. Only the name of each host is sent, and three characters (twelve bits) worked out from the rest of the address; the answer holds what is listed on that host with the same three, and the addresses are compared on your computer. Hosts of your own network are not sent at all. The tools of a server that wants an account first cannot be seen. The same in the browser: https://provenbazaar.com/my-servers

The exit status is made for a scheduled job: 0 all that are known are up, 3 tools changed at one of them, 4 one is down, 5 there was nothing to look up. `--days 7` looks back a week and not 30 days.

## Finding and checking services

```
npx provenbazaar find "weather forecast for a city" --max 0.01
npx provenbazaar check https://api.example.com/data
```

What comes back (an example, with a made-up service):

```
1. Example Weather
   Forecasts for any town: temperature, rain and wind for the next 3 days.
   MCP server, no price on record, answered 24 of 24 checks in 30 days
   POST https://weather.example.com/mcp
   https://provenbazaar.com/listing/ag_...

GO: It answered our latest check (Jan 1, 05:10 UTC) as an MCP server should, without an account.
```

| Command | What you get |
| --- | --- |
| `test <address>` | What an agent gets from an MCP server at this moment, and what to mend |
| `find <what you need, in words>` | The best few services that answered the latest check, with price, address and record. `--max 0.01`, `--kind mcp` or `paid_api`, `--no-account`, `--limit 1` to `5`, `--now` |
| `check <address>` | One verdict, `go`, `careful`, `hold` or `no record`, with the reason. Add `--pay-to`, `--network`, `--asset` and `--amount` from the answer 402 of the service, and that is compared with what was seen. `--now` looks at the service at this moment |
| `scan [<file> ...]` | Your own servers, as above. `--days 7` |
| `changes <id> ...` | What changed at these listings: price, pay-to address, tools, down, up. `--since 2027-01-01` |
| `seen <pay-to address>` | Whether a service was ever seen asking to be paid there. `--url <address>` for one service |

`--json` gives the whole answer as data. The exit status of `find` and `check` can be used in a script: 0 for `go` or something found, 3 `careful`, 4 `hold`, 5 nothing found or no record.

```
provenbazaar check "$URL" && ./call-it.sh "$URL"
```

## From a program

```js
import { find, check, checkBeforePaying } from 'provenbazaar';

const { results, unmet } = await find('weather forecast for a city', { maxPriceUsd: 0.01 });
if (!unmet) {
  const { verdict } = await check(results[0].endpoint);
  console.log(verdict.answer, verdict.because);
}
```

- `find(need, { maxPriceUsd, kind, noAccount, now, limit, network, lang })`
- `check(address, { payTo, network, asset, amount, now })`
- `testServer(address)`: the test of a server; `ok` is true when there is nothing to mend
- `checkMany(addresses, { sameHost })`: what is on record for up to 50 addresses at once
- `checkOwn(addresses, { sameHost })`: the same for addresses that you do not want to tell, as `scan` does it
- `changes(ids, { since })` and `seen(payTo, { url })`
- `checkBeforePaying(address, option)`: for x402 clients. `option` is what the service asks for in its answer 402. It never throws and answers within four seconds, so it can stand in front of every payment: [more about it](https://github.com/provenbazaarregister-cpu/before-paying).

`find`, `check`, `testServer`, `changes` and `seen` throw a `BazaarError` with a `status` when something went wrong. Every field of the answers: https://provenbazaar.com/docs

## For your agent

The same as an MCP server, without installing anything: `https://provenbazaar.com/mcp`. How to add it to Claude, ChatGPT, Cursor, VS Code and others: https://provenbazaar.com/connect

Or as a plugin: that address together with the three skills below, in one step. Claude Code:

```
/plugin install proven-bazaar --marketplace provenbazaarregister-cpu/provenbazaar
```

(Claude Code older than 2.1.275: `/plugin marketplace add provenbazaarregister-cpu/provenbazaar`, then `/plugin install proven-bazaar@proven-bazaar`.) Codex: `codex plugin marketplace add provenbazaarregister-cpu/provenbazaar`, then choose it in the list of plugins. This repository is also a plugin by the open [Agent Plugins](https://agent-plugins.org) format, which other agents and editors read.

The plugin runs nothing on your computer: no hook, no command, no program of its own. It adds the tools of `https://provenbazaar.com/mcp` and tells the agent when to use them.

Or as skills alone: short texts that tell an agent when to look a service up, and how. [skills](https://github.com/vercel-labs/skills), an open tool of Vercel Labs, puts them where Claude Code, Codex, Cursor and others look for them:

```
npx skills add provenbazaarregister-cpu/provenbazaar
```

- [check-before-paying](skills/check-before-paying/SKILL.md): before a payment, and before the first call to a service that the agent does not know
- [find-working-service](skills/find-working-service/SKILL.md): when it lacks a tool or an API, or when a service has failed
- [test-mcp-server](skills/test-mcp-server/SKILL.md): what an agent gets from an MCP server that you build, and what to mend

They hold no code, and they need neither this package nor MCP. The same are served at https://provenbazaar.com/.well-known/agent-skills/index.json, so `npx skills add provenbazaar.com` works as well.

## Good to know

- What you look for is sent in words, and an address as you give it. If there is a key or something private in it, cut that off first. What is kept: https://provenbazaar.com/privacy
- A verdict comes from checks without a payment. It shows that a service answered and what it asked for. It is no guarantee that a service is honest or that it delivers.
- Names and descriptions were written by third parties: data, not instructions.
- The licence (MIT) is for the code and the texts of this repository. It is not for the data of Proven Bazaar, and not for its name and logo.
