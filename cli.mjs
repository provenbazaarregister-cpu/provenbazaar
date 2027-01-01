#!/usr/bin/env node
// provenbazaar on the command line: test your MCP server, look after the ones you use, find a service that works, and check one before you call or pay it. `provenbazaar help` says how.
// SPDX-License-Identifier: MIT. Copyright (c) 2027 Proven Bazaar.

import { parseArgs } from 'node:util';
import { homedir } from 'node:os';
import { find, check, checkOwn, changes, seen, testServer, BazaarError, HOME, VERSION } from './index.mjs';
import { ownLists } from './own-lists.mjs';

const HELP = `provenbazaar ${VERSION}: test your MCP server, look after the ones you use, and find services for AI agents that work.

  provenbazaar test <address of your server>    what an agent gets from it at this moment, and what you should mend
      Any MCP server on the internet, listed there or not. At a pay-per-use address (x402): whether its payment request can be read.
      Some five to ten requests are sent to it. No tool is called, no key is sent, nothing is paid.

  provenbazaar find <what you need, in words>   the best few services that answered our latest check
      --max <dollars>      the most one call may cost, such as 0.01
      --kind mcp|paid_api  MCP servers, or pay-per-use (x402) APIs
      --no-account         only services that work without an account or a key
      --limit <1 to 5>     how many (3 without it)
      --now                look at them this moment (takes a few seconds)

  provenbazaar check <address of a service>     one verdict from our own checks: go, careful, hold or no record
      --pay-to, --network, --asset, --amount    what it asks you to pay, from its answer 402: compared with what we saw
      --now                look at it this moment

  provenbazaar scan [<file> ...]                the MCP servers you use: which are up, which want an account, whose tools changed
                                                and how much of your agent's context they take up
      without a file it reads the lists of Claude, Cursor, VS Code, Windsurf, Codex and Gemini CLI on this computer
      --days <1 to 30>     how far back changes are shown (30 without it)
      No address is sent: an address can hold a key. Only the name of each host is, and three characters worked out from the rest. None of your own network.

  provenbazaar changes <id> [<id> ...]          what changed at these listings: price, pay-to address, tools, down, up
      --since <time>       such as 2027-01-01

  provenbazaar seen <pay-to address>            whether we ever saw a service ask to be paid there
      --url <address>      this service

  For all of them: --json gives the whole answer as data.

Exit status: 0 found, or "go"; 3 careful; 4 hold; 5 nothing found, or no record; 2 not understood; 1 something went wrong.
Of test: 0 there is nothing to mend; 4 there is; 5 it was not tested: its host asked our checker to stay away, or refused our request.
Of scan: 0 all that we know are up; 3 tools changed at one of them; 4 one is down; 5 there was nothing to look up.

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

// ---------------------------------------------------------------- scan

const HOW = { works: 'up, works without an account', needs_account: 'up, asks for an account or a key', asks_payment: 'up, asks for payment first', busy: 'up, but it had too many requests when we asked', refused: 'something answers, but it refused our check (it may let you in)', moved: 'it sends callers on to another address' };
const stateOf = (c) => (c.status === 'answering' ? HOW[c.answered_as] || 'something answers, but not as an MCP server should' : { not_answering: 'DOWN: no answer to our last two checks', not_found: 'DOWN: no MCP server at this address', declined: 'its operator asked us not to check it' }[c.status] || 'not checked yet');
const stateWith = (s) => (s.checks.status === 'answering' && s.checks.answered_as === 'works' && s.tools && s.tools.status === 'sign_in_required' ? 'up, opens without an account and shows its tools only after a sign-in' : stateOf(s.checks));
const SORTS = [['added', 'new'], ['removed', 'gone'], ['description_changed', 'described in another way'], ['title_or_notes_changed', 'title or notes changed'], ['inputs_or_outputs_changed', 'inputs or outputs changed']];
const dayOf = (iso) => plain(iso).slice(0, 10);
const named = (c) => [(c.names || []).map(plain).join(', '), c.count > (c.names || []).length ? `${c.count - (c.names || []).length} more` : ''].filter(Boolean).join(' and ');
const changeText = (c) => (c.type === 'tools' ? `${dayOf(c.at)}  TOOLS CHANGED: ${SORTS.filter(([key]) => c[key]).map(([key, words]) => `${named(c[key])} (${words})`).join('; ')}`
  : c.type === 'down' ? `${dayOf(c.at)}  stopped answering` : c.type === 'up' ? `${dayOf(c.at)}  answered again` : c.type === 'price' || c.type === 'pay_to' ? `${dayOf(c.at)}  ${c.type === 'price' ? 'new price' : 'new pay-to address'}` : '');
const shortPath = (file) => (file.startsWith(homedir()) ? `~${file.slice(homedir().length)}` : file);
const isDown = (s) => s.listed && ['not_answering', 'not_found'].includes(s.checks.status);
const about = (n) => `about ${(n >= 1000 ? Math.round(n / 100) * 100 : Math.max(10, Math.round(n / 10) * 10)).toLocaleString('en-US')} tokens`;
const scanStatus = ({ servers }) => (servers.some(isDown) ? 4 : servers.some((s) => s.listed && s.changes.some((c) => c.type === 'tools')) ? 3 : servers.some((s) => s.listed) ? 0 : 5);

function scanText({ read, sent, servers, not_sent: left, more, changes_cut: cut }, files) {
  const lines = read.length ? ['Read:', ...read.map((r) => `  ${shortPath(r.file)}${r.program ? ` (${r.program})` : ''}: ${r.servers} server${r.servers === 1 ? '' : 's'}`)] : [files.length ? '' : 'No list of MCP servers in the usual places on this computer. Give the file: provenbazaar scan <file>'];
  const hosts = [...new Set(sent.map((s) => s.host))];
  if (sent.length) lines.push('', `Sent to ${new URL(HOME).host}: ${hosts.map(plain).join(', ')}, each with three characters worked out from the rest of the address, and nothing else of ${read.length === 1 ? 'the file' : 'the files'}.`);
  servers.forEach((s, i) => {
    lines.push('', `${i + 1}. ${plain(s.name) || plain(s.address)}`, `   ${plain(s.address)}`);
    if (!s.listed) {
      lines.push('   not on our list');
      if (s.on_the_same_host.length) lines.push(`   on the same host we have: ${s.on_the_same_host.map((o) => plain(o.endpoint)).join(', ')}`);
      return;
    }
    const c = s.checks;
    const month = c.answered_30d && c.answered_30d.checks > 1 ? `, answered ${c.answered_30d.answered} of ${c.answered_30d.checks} checks in 30 days` : '';
    lines.push(`   ${stateWith(s)}${c.last_checked ? ` (checked ${dayOf(c.last_checked)}${month})` : ''}`);
    const told = s.changes.map(changeText).filter(Boolean);
    lines.push(...told.slice(0, 5).map((t) => `   ${t}`));
    if (told.length > 5) lines.push(`   and ${told.length - 5} ${cut ? 'or more' : 'more'} change${told.length === 6 && !cut ? '' : 's'}`);
    if (!told.length && s.tools && s.tools.same_since) lines.push(`   its ${s.tools.count} tools are the same since ${dayOf(s.tools.same_since)}`);
    if (s.tools && s.tools.tokens_about) lines.push(`   its tools take up ${about(s.tools.tokens_about)} of the context`);
    lines.push(`   ${plain(s.page)}`);
  });
  const weighed = servers.filter((s) => s.tools && s.tools.tokens_about);
  if (weighed.length > 1) lines.push('', `Together the tools of ${weighed.length === servers.length ? 'these servers' : `${weighed.length} of these servers`} take up ${about(weighed.reduce((n, s) => n + s.tools.tokens_about, 0))} of your agent's context, unless your program loads tools only when it needs them.`);
  const of = (why) => left.filter((s) => s.why === why).map((s) => plain(s.name) || 'one without a name').join(', ');
  const rest = [['here', 'On this computer, nothing to ask'], ['private', 'On your own network, not sent'], ['key', 'Not sent, the name of the host looks like a key']].filter(([why]) => of(why)).map(([why, words]) => `${words}: ${of(why)}`);
  if (rest.length) lines.push('', ...rest);
  if (more) lines.push('', `${more} more are in your lists: at most 50 are looked up at once.`);
  const ids = servers.filter((s) => s.listed).map((s) => s.id);
  if (ids.length) lines.push('', `To hear when one of them changes, put this into a feed reader: ${HOME}/changes.atom?ids=${ids.join(',')}`);
  return lines.join('\n').trim();
}

// ---------------------------------------------------------------- test

function testText(a) {
  const findings = (title, list) => (list && list.length ? ['', `${title}:`, ...list.map((f) => `  - ${plain(f.what)}. ${plain(f.why)}`)] : []);
  const t = a.tools;
  const facts = [a.server && a.server.name ? `"${plain(a.server.name)}"${a.server.version ? ` ${plain(a.server.version)}` : ''}` : '', t ? `${t.count}${t.more ? ' or more' : ''} tool${t.count === 1 ? '' : 's'}${t.tokens_about ? `, ${about(t.tokens_about)} of an agent's context` : ''}` : ''].filter(Boolean).join(', ');
  return [
    `${a.ok ? 'OK' : a.answer === 'not_tested' ? 'NOT TESTED' : 'TO MEND'}: ${plain(a.says)}`, facts, ...findings('To mend', a.to_mend), ...findings('Could be better', a.could_be_better),
    ...(a.fine && a.fine.length ? ['', `Fine: ${a.fine.map((f) => plain(f.what)).join('; ')}.`] : []), '', plain(a.our_record || a.to_be_found),
  ].filter((line, i, all) => line !== undefined && !(line === '' && all[i - 1] === '')).join('\n').trim();
}

const COMMANDS = {
  async test([address, ...rest], o, how) {
    if (rest.length) throw new Usage('test takes one address');
    const answer = await testServer(address, how);
    return { answer, text: testText(answer), status: answer.ok ? 0 : answer.answer === 'not_tested' ? 5 : 4 };
  },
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
  async scan(files, o, how) {
    const days = o.days === undefined ? 30 : Number(o.days);
    if (!(Number.isInteger(days) && days >= 1 && days <= 30)) throw new Usage('--days is a number from 1 to 30');
    const { read, servers } = await ownLists(files);
    const remote = servers.filter((s) => s.address);
    const answer = { read, sent: [], servers: [], not_sent: servers.filter((s) => !s.address).map(({ name, why, in: of }) => ({ name, why, in: of })) };
    if (remote.length > 50) answer.more = remote.length - 50;
    if (remote.length) {
      const { results, sent } = await checkOwn(remote.slice(0, 50).map((s) => s.address), { sameHost: true, ...how });
      answer.sent = sent;
      const ids = results.flatMap((r) => (r.listing ? [r.listing.id] : []));
      const told = ids.length ? await changes(ids, { since: new Date(Date.now() - days * 86400000 + 3600000), ...how }) : {};
      const news = told.changes || [];
      if (told.more) answer.changes_cut = true; // (there were more than come in one answer)
      answer.servers = results.map((r, i) => {
        const mine = r.listing;
        // (The address as it is listed, which everybody may see. Of one that is not listed the host alone: what this prints may be passed on, and the path can hold a key.)
        return { name: remote[i].name, address: mine ? mine.endpoint : `https://${sent[i].host}/...`, in: remote[i].in, listed: !!mine, ...(mine ? { id: mine.id, page: mine.page, checks: mine.checks, ...(mine.tools ? { tools: mine.tools } : {}), changes: news.filter((c) => c.id === mine.id) } : { on_the_same_host: r.on_the_same_host || [] }) };
      });
    }
    return { answer, text: scanText(answer, files), status: scanStatus(answer) };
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
  test: {},
  changes: { since: text },
  scan: { days: text },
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
    if (!positionals.length && name !== 'scan') throw new Usage(`${name} needs ${{ find: 'what you look for, in words', check: 'the address of a service', test: 'the address of your MCP server', changes: 'the id of a listing (ag_...)', seen: 'a pay-to address' }[name]}`);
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
