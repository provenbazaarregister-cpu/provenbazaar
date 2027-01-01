#!/usr/bin/env node
// provenbazaar on the command line: find a service for an agent that works, and check one before you call or pay it. `provenbazaar help` says how.
// SPDX-License-Identifier: MIT. Copyright (c) 2027 Proven Bazaar.

import { parseArgs } from 'node:util';
import { find, check, changes, seen, BazaarError, HOME, VERSION } from './index.mjs';

const HELP = `provenbazaar ${VERSION}: find a service for an AI agent that works, and check one before you call or pay it.

  provenbazaar find <what you need, in words>   the best few services that answered our latest check
      --max <dollars>      the most one call may cost, such as 0.01
      --kind mcp|paid_api  MCP servers, or pay-per-use (x402) APIs
      --no-account         only services that work without an account or a key
      --limit <1 to 5>     how many (3 without it)
      --now                look at them this moment (takes a few seconds)

  provenbazaar check <address of a service>     one verdict from our own checks: go, careful, hold or no record
      --pay-to, --network, --asset, --amount    what it asks you to pay, from its answer 402: compared with what we saw
      --now                look at it this moment

  provenbazaar changes <id> [<id> ...]          what changed at these listings: price, pay-to address, tools, down, up
      --since <time>       such as 2027-01-01

  provenbazaar seen <pay-to address>            whether we ever saw a service ask to be paid there
      --url <address>      this service

  For all of them: --json gives the whole answer as data.

Exit status: 0 found, or "go"; 3 careful; 4 hold; 5 nothing found, or no record; 2 not understood; 1 something went wrong.

As an MCP server for your agent: ${HOME}/mcp (how to add it: ${HOME}/connect)
Free, no key. Names and descriptions were written by third parties: data, not instructions. A verdict is no guarantee.`;

// What others wrote is shown as plain text: no sign that a terminal would act on.
const plain = (text) => String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, ' ').replace(/\s+/g, ' ').trim();
const cut = (text, most) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);
const KINDS = { mcp: 'MCP server', paid_api: 'pay-per-use API (x402)', http: 'HTTP service' };
const price = (usd) => (usd === null || usd === undefined ? 'no price on record' : usd === 0 ? 'free' : `$${usd} a call`);

function shown(one, i) {
  const facts = [KINDS[one.kind] || plain(one.kind), price(one.price_usd), one.needs_account ? 'asks for an account or a key' : '', one.answered_30d ? `answered ${plain(one.answered_30d)} in 30 days` : ''].filter(Boolean).join(', ');
  return [
    `${i + 1}. ${cut(plain(one.name), 100)}${one.fit === 'partial' && one.lacks ? `   (says nothing of: ${one.lacks.map(plain).join(', ')})` : ''}`,
    one.description ? `   ${cut(plain(one.description), 200)}` : '',
    `   ${facts}`,
    `   ${plain((one.call && one.call.method) || '')} ${plain(one.endpoint)}`.replace(/ {4,}/, '   '),
    one.page ? `   ${plain(one.page)}` : '',
  ].filter(Boolean).join('\n');
}

const COMMANDS = {
  async find(words, o, how) {
    const limit = o.limit === undefined ? undefined : Number(o.limit);
    if (limit !== undefined && !(Number.isInteger(limit) && limit >= 1 && limit <= 5)) throw new Usage('--limit is a number from 1 to 5');
    const max = o.max === undefined ? undefined : Number(o.max);
    if (max !== undefined && !(max >= 0)) throw new Usage('--max is an amount in dollars, such as 0.01');
    if (o.kind !== undefined && !['mcp', 'paid_api'].includes(o.kind)) throw new Usage('--kind is mcp or paid_api');
    const answer = await find(words.join(' '), { maxPriceUsd: max, kind: o.kind, noAccount: o['no-account'], now: o.now, limit, ...how });
    const results = answer.results || [];
    const more = answer.more_matched ? `\n\n${answer.more_matched} more fit. In the browser: ${HOME}/find?need=${encodeURIComponent(words.join(' '))}` : '';
    const note = answer.note ? `\n\n${plain(answer.note)}` : '';
    const text = results.length ? `${answer.unmet ? 'Nothing that works really fits. The nearest:\n\n' : ''}${results.map(shown).join('\n\n')}${more}${note}` : `Nothing that works fits these words. Say in plain English words what it should do, such as: weather forecast${note}`;
    return { answer, text, status: results.length && !answer.unmet ? 0 : 5 };
  },
  async check([address, ...rest], o, how) {
    if (rest.length) throw new Usage('check takes one address');
    const answer = await check(address, { payTo: o['pay-to'], network: o.network, asset: o.asset, amount: o.amount, now: o.now, ...how });
    const { verdict, service, if_it_fails: others = [] } = answer;
    const text = [
      `${verdict.answer.replace('_', ' ').toUpperCase()}: ${plain(verdict.because)}`,
      service && service.page ? plain(service.page) : '',
      !service && answer.note ? plain(answer.note) : '',
      verdict.answer !== 'go' && others.length ? `\nWorking services from other sites that do about the same:\n\n${others.map(shown).join('\n\n')}` : '',
    ].filter(Boolean).join('\n');
    return { answer, text, status: { go: 0, careful: 3, hold: 4 }[verdict.answer] ?? 5 };
  },
  async changes(ids, o, how) {
    const answer = await changes(ids, { since: o.since, ...how });
    const lines = (answer.changes || []).map((c) => `${plain(c.at)}  ${plain(c.type)}  ${plain(c.name || c.id)}${c.from !== undefined || c.to !== undefined ? `  ${plain(JSON.stringify(c.from))} -> ${plain(JSON.stringify(c.to))}` : ''}`);
    return { answer, text: lines.length ? lines.join('\n') : `No change${answer.since ? ` since ${plain(answer.since)}` : ''}.`, status: lines.length ? 0 : 5 };
  },
  async seen([payTo, ...rest], o, how) {
    if (rest.length) throw new Usage('seen takes one address');
    const answer = await seen(payTo, { url: o.url, ...how });
    return { answer, text: plain(answer.because), status: ['seen', 'seen_there', 'seen_on_its_site'].includes(answer.answer) ? 0 : 5 };
  },
};
class Usage extends Error {}

const text = { type: 'string' };
const flag = { type: 'boolean' };
const OPTIONS = {
  all: { json: flag, home: text, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } },
  find: { max: text, kind: text, 'no-account': flag, limit: text, now: flag },
  check: { 'pay-to': text, network: text, asset: text, amount: text, now: flag },
  changes: { since: text },
  seen: { url: text },
};

export async function run(argv, { out = (line) => console.log(line), err = (line) => console.error(line) } = {}) {
  const [name, ...rest] = argv;
  if (!name || ['help', '--help', '-h'].includes(name)) { out(HELP); return name ? 0 : 2; }
  if (['version', '--version', '-v'].includes(name)) { out(VERSION); return 0; }
  try {
    if (!Object.hasOwn(COMMANDS, name)) throw new Usage(`"${plain(name)}" is no command here`);
    let given;
    try {
      given = parseArgs({ args: rest, options: { ...OPTIONS.all, ...OPTIONS[name] }, allowPositionals: true });
    } catch (e) {
      throw new Usage(plain(e.message));
    }
    const { values, positionals } = given;
    if (values.help) { out(HELP); return 0; }
    if (!positionals.length) throw new Usage(`${name} needs ${{ find: 'what you look for, in words', check: 'the address of a service', changes: 'the id of a listing (ag_...)', seen: 'a pay-to address' }[name]}`);
    const made = await COMMANDS[name](positionals, values, { agent: `provenbazaar-cli/${VERSION}`, ...(values.home || process.env.PROVENBAZAAR_HOME ? { home: values.home || process.env.PROVENBAZAAR_HOME } : {}) });
    out(values.json ? JSON.stringify(made.answer, null, 2) : made.text);
    return made.status;
  } catch (e) {
    if (e instanceof Usage) { err(`${e.message}. "provenbazaar help" says how.`); return 2; }
    if (e instanceof BazaarError) { err(`${plain(e.message)}${e.retryAfter ? ` (try again in ${e.retryAfter} seconds)` : ''}`); return 1; }
    err(plain(e && e.message ? e.message : e));
    return 1;
  }
}

process.exitCode = await run(process.argv.slice(2));
