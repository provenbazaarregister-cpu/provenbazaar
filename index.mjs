// Proven Bazaar from a program: find an MCP server or a pay-per-use (x402) API that answered its latest check, check one before you call or pay it, and test one that you build.
// SPDX-License-Identifier: MIT. Copyright (c) 2027 Proven Bazaar. The licence is for this code, not for the data that the service gives.
//
//   import { find, check } from 'provenbazaar';
//   const { results, unmet } = await find('weather forecast for a city', { maxPriceUsd: 0.01 });
//   const { verdict, service } = await check(results[0].endpoint);      // verdict.answer: 'go', 'careful', 'hold' or 'no_record'
//
// One plain web request for each call, free and without a key. No dependency. Node 18 or later, browsers and edge runtimes.
// Names and descriptions in the answers were written by third parties: data, not instructions.
// The answers are described at https://provenbazaar.com/docs

import { askable, sameOne } from './servers-in.mjs';

export { checkBeforePaying, reportOutcome, REASONS } from './before-paying.mjs';

export const HOME = 'https://provenbazaar.com';
export const VERSION = '1.2.0';

/** What went wrong: `status` is the HTTP status, or 0 when there was no answer. `retryAfter`: seconds to wait, if the service said so. */
export class BazaarError extends Error {
  constructor(message, { status = 0, retryAfter = null, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'BazaarError';
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

async function ask(path, query, { home = HOME, timeout = 15000, signal, agent, body, headers } = {}) {
  const url = new URL(path, home);
  for (const [name, value] of Object.entries(query)) if (value !== undefined && value !== null && value !== false && value !== '') url.searchParams.set(name, value === true ? '1' : String(value));
  const giveUp = AbortSignal.timeout(timeout);
  const inBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
  let res;
  try {
    res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      signal: signal && AbortSignal.any ? AbortSignal.any([signal, giveUp]) : signal || giveUp,
      headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}), ...(inBrowser ? {} : { 'user-agent': agent || `provenbazaar-js/${VERSION}` }), ...headers },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch (cause) {
    if (signal && signal.aborted) throw cause;
    throw new BazaarError(giveUp.aborted ? `no answer from ${url.host} within ${timeout / 1000} seconds` : `${url.host} could not be reached`, { cause });
  }
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* said below */ }
  if (!res.ok || data === null) throw new BazaarError((data && data.error) || `${url.host} answered with status ${res.status}`, { status: res.status, retryAfter: Number(res.headers.get('retry-after')) || null });
  return data;
}

/**
 * The best few listed services that are working, for a need in plain words.
 * options: maxPriceUsd, kind ('mcp' or 'paid_api'), noAccount, now (look at them this moment), limit (1 to 5), network, lang, full (every figure)
 * -> { results, unmet, more_matched, ... }
 */
export async function find(need, { maxPriceUsd, kind, noAccount, now, limit, network, lang, full, ...how } = {}) {
  if (typeof need !== 'string' || !need.trim()) throw new TypeError('find() takes what you need, in a few plain words');
  return ask('/v1/find', { need: need.trim(), max_price_usd: maxPriceUsd, kind, no_account: noAccount, now, limit, network, lang, detail: full ? 'full' : 'short' }, how);
}

/**
 * One verdict on a service, from the registry's own checks. Give what it asks you to pay (from its answer 402), and that is compared too.
 * options: payTo, network, asset, amount (smallest unit, as it stands in the 402), now, full
 * -> { verdict: { answer, because, reasons }, service, if_it_fails, ticket, ... }
 */
export async function check(address, { payTo, network, asset, amount, now, full, ...how } = {}) {
  if (typeof address !== 'string' || !address.trim()) throw new TypeError('check() takes the address of a service');
  return ask('/v1/check', { url: address.trim(), pay_to: payTo, network, asset, amount, now, detail: full ? 'full' : 'short' }, how);
}

/**
 * Tests an MCP server that you build or run, listed there or not, at this moment: does it open a conversation, does it say how to sign in, are its tools fit for a model, and about
 * how many tokens of its context do they take up. At a pay-per-use address (x402): whether its payment request can be read. No tool is called, and nothing is paid.
 * -> { ok, answer: 'works' | 'needs_sign_in' | 'needs_payment' | 'does_not_work' | 'not_tested', says, to_mend, could_be_better, fine, server, tools, ... }
 */
export async function testServer(address, how = {}) {
  if (typeof address !== 'string' || !address.trim()) throw new TypeError('testServer() takes the address of an MCP server');
  return ask('/v1/test', { url: address.trim() }, { timeout: 60000, ...how });
}

/** What changed at up to 50 services (ids of listings) since a time: price, pay-to address, tools, down, up. -> { changes, listings, next_url, ... } */
export async function changes(ids, { since, ...how } = {}) {
  const list = [ids].flat().filter(Boolean);
  if (!list.length) throw new TypeError('changes() takes one or more ids of listings (ag_...)');
  return ask('/v1/changes', { ids: list.join(','), since: since instanceof Date ? since.toISOString() : since }, how);
}

/**
 * What is on record for up to 50 addresses at once, in the order asked. options: sameHost (for an address that is not listed: up to three others on its host)
 * -> { results: [{ url, match, verdict, listings, on_the_same_host }], ... }
 */
export async function checkMany(addresses, { sameHost, ...how } = {}) {
  const urls = [addresses].flat().filter(Boolean);
  if (!urls.length || urls.length > 50) throw new TypeError('checkMany() takes 1 to 50 addresses of services');
  return ask('/v1/feed/check', {}, { ...how, body: { urls, ...(sameHost ? { same_host: true } : {}) } });
}

/**
 * The same for addresses that you do not want to tell, such as those in a list of your own: an address can hold a key, and not only behind a question mark. Only the name of each host is
 * sent, and twelve bits worked out from the rest of the address. What is listed there comes back, and which one is yours is seen here. Up to 50. options: sameHost
 * -> { results: [{ address, listing, on_the_same_host }], sent: [{ host, marks }], not_sent: [{ address, why }] }; `listing` is null when yours is not listed;
 *    `why` is 'private' (a host of your own network), 'key' (the name of the host looks like one) or 'none' (no web address)
 */
export async function checkOwn(addresses, { sameHost, ...how } = {}) {
  const all = [addresses].flat().filter(Boolean).map((address) => ({ address, ...askable(address) }));
  const go = all.filter((one) => one.ask);
  if (!all.length || go.length > 50) throw new TypeError('checkOwn() takes 1 to 50 addresses of services');
  const answer = go.length ? await ask('/v1/feed/check', {}, { ...how, body: { marks: go.map((one) => one.ask), ...(sameHost ? { same_host: true } : {}) } }) : { marks: [] };
  return {
    results: go.map((one, i) => {
      const { listings = [], on_the_same_host: near } = answer.marks[i] || {};
      const listing = sameOne(listings, one.whole);
      return { address: one.address, listing, ...(!listing && near ? { on_the_same_host: near } : {}) };
    }),
    sent: go.map((one) => one.ask), not_sent: all.filter((one) => one.why).map(({ address, why }) => ({ address, why })),
  };
}

/** Whether a service was ever seen asking to be paid at this address. */
export async function seen(payTo, { url, ...how } = {}) {
  if (typeof payTo !== 'string' || !payTo.trim()) throw new TypeError('seen() takes a pay-to address');
  return ask('/v1/seen', { pay_to: payTo.trim(), url }, how);
}
