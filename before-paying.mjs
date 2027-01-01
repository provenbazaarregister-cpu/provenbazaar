// Before your program pays a service: what is on record about it, and whether the payment it asks for now is the one seen there.
// SPDX-License-Identifier: MIT. Copyright (c) 2026 Proven Bazaar. The licence is for this file, not for the data it asks for.
//
//   import { checkBeforePaying } from './before-paying.mjs';
//   const seen = await checkBeforePaying('https://api.example.com/data', { payTo: '0x...', network: 'eip155:8453', asset: '0x...', amount: '3000' });
//   if (seen.result !== 'matches' && !seen.reasons.includes('registry_not_reached')) askThePerson(seen.reasons);
//
// The second argument is what the service asks for in its answer 402, the entry of "accepts" that you would pay, as it stands there: `amount`
// (or `maxAmountRequired`) in the smallest unit of the token, '3000' and not '0.003'. Without it you see the record alone. What you leave out of
// it is not compared, and nothing "matches" without `payTo`.
// One request to the registry below, with the address of the service and nothing else about you or the payment. The address is sent as you
// give it, with everything after a "?": if there is a key or something private in it, cut that off first. No key, no dependency.
// Runs in Node 18 or later, in browsers, and in edge runtimes. (A passport is read from Node 20 on. In an older one the registry is asked in its place.)
//
// -> { result, reasons, verdict, record, page, ticket }
//   result   'matches'   it answered the latest check, and what it asks for now is what was seen then, or less
//            'differs'   it asks for something else than at the latest check, or the pay-to address is new (the last 7 days) or not its main one
//            'problem'   at the latest check it did not answer, or not the way such a service does
//            'unknown'   nothing to compare with: not on record, not checked lately, or the registry could not be reached
//   reasons  short codes, the same words for the same thing: see REASONS
//   verdict  what the registry makes of its record alone, { answer: 'go', 'careful', 'hold' or 'no_record', because, reasons }, or null. It knows
//            more than the reasons here (such as a service that often misses its checks), and not what you are asked to pay: that stays with you
//   record   what the registry has on record for this address, or null
//   page     the record as a page for a person, or null
//   ticket   for reportOutcome() below, or null
//
// The record is that of the latest check, as a rule not older than a day. With the option `now` the registry looks at the service at this moment (one
// small request without a payment) and the comparison is with what comes back: checkBeforePaying(url, option, { now: true }). `looked_at` in the
// result says when that was, or null when there was no look: a service is looked at only so often.
//
// It answers within four seconds, or twelve with `now` (option `timeout`, in milliseconds), whatever happens.
// If we are down, that is `unknown` with the reason `registry_not_reached`: let your own rules decide then, and do not stop a payment because of us.
//
// It never throws, it never pays, and it decides nothing: what to do with the answer is up to you. "matches" does not mean that a service is
// honest or that it delivers. "differs" can be ordinary: some sellers use a new address for each payment (reason "pay_to_changes_often").
//
// A service can carry what the registry measured of it: a passport, signed and dated, in the header Proven-Bazaar-Passport of its answer 402.
// Give it as `passport` beside payTo, and while it is good the registry is not asked at all (`record` then holds what the passport says).
//
// Afterwards, if you like: await reportOutcome(seen.ticket, 'delivered'), or 'failed', 'wrong', 'not_used'. One request with these two words.

const REGISTRY = 'https://provenbazaar.com';
// The public keys that sign passports, by their id. (New ones are at /.well-known/jwks.json of the registry.)
const KEYS = { 'af2cdb63200afe67': 'I_G039CTLQtlXHurI4ETmok6VEOYB1IrTcPs7JICgPU' };

export const REASONS = {
  not_on_record: 'The registry has no record for this address.',
  not_checked_lately: 'There is no result of the last four days.',
  registry_not_reached: 'The registry did not answer in time.',
  other_payment_option: 'It was seen with another network or token, so there is nothing to compare this payment with.',
  no_payment_request: 'At the latest check it asked for no payment that could be read, so there is nothing to compare this one with.',
  not_answering: 'It did not answer the latest check.',
  unexpected_answer: 'It answered the latest check, but not the way such a service does.',
  payment_request_problem: 'Its payment request was not well-formed at the latest check.',
  pay_to_differs: 'It asks for payment to another address than at the latest check.',
  pay_to_also_seen: 'Its payment request names more than one address, and this one is not the main one.',
  pay_to_not_compared: 'You gave no payTo, so the address that would be paid was not compared.',
  amount_higher: 'It asks for more than at the latest check.',
  amount_not_compared: 'The amount could not be compared: it has to be a whole number, in the smallest unit of the token.',
  pay_to_new: 'Its pay-to address changed in the last 7 days.',
  pay_to_changes_often: 'Its pay-to address changes often: some sellers use a new one for each payment.',
  sign_in_required: 'It asks for an account or a key.',
};

const WEEK = 7 * 86400000;
const PROBLEM = ['not_answering', 'unexpected_answer', 'payment_request_problem'];
const DIFFERS = ['pay_to_differs', 'pay_to_also_seen', 'amount_higher', 'pay_to_new'];
// Addresses that begin with 0x are the same in capital and small letters; all others are compared as they are.
const same = (a, b) => String(a) === String(b) || (/^0x/i.test(String(a)) && String(a).toLowerCase() === String(b).toLowerCase());
const whole = (value) => (/^\d{1,78}$/.test(String(value)) ? BigInt(value) : null);
// Version 1 of x402 calls networks by plain names; the registry has the form of version 2.
const PLAIN_NAMES = {
  base: 'eip155:8453', 'base-sepolia': 'eip155:84532', ethereum: 'eip155:1', polygon: 'eip155:137', avalanche: 'eip155:43114',
  solana: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp', 'solana-devnet': 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1',
};
const networkOf = (name) => (Object.hasOwn(PLAIN_NAMES, name) ? PLAIN_NAMES[name] : name);

export function compare(checks, given = {}, now = Date.now()) {
  // Whatever is given is meant as the payment: one that has no payTo in it, by any mistake, must never look like one that fits.
  // (Only {} and nothing at all are no payment; a promise that nobody waited for, a list or a text is a mistake.)
  const asked = given && typeof given === 'object' ? given : {};
  const plain = given === undefined || (given === asked && Object.getPrototypeOf(given) === Object.prototype);
  const asks = !plain || Object.keys(asked).some((name) => name !== 'passport');
  const reasons = [];
  if (!checks || ['not_checked_yet', 'not_checked_recently', 'declined'].includes(checks.status)) return { result: 'unknown', reasons: ['not_checked_lately'] };
  if (checks.status !== 'answering' || checks.detail === 'missed_last_check') reasons.push('not_answering');
  else if (checks.detail === 'sign_in_required') reasons.push('sign_in_required');
  // (payment_required: an MCP server that asks for payment first, as it should.)
  else if (checks.detail !== 'ok' && checks.detail !== 'payment_required') reasons.push('unexpected_answer');
  const seen = checks.payment_request;
  if (seen && seen.well_formed === false) reasons.push('payment_request_problem');
  // (The amount under either name. Two that differ are none that could be read.)
  const amounts = [asked.amount, asked.maxAmountRequired].filter((value) => value !== undefined && value !== null);
  const amount = amounts.length > 1 && String(amounts[0]) !== String(amounts[1]) ? '' : amounts[0];
  let compared = !asks;
  if (seen && seen.well_formed) {
    if (seen.pay_to_changes >= 3) reasons.push('pay_to_changes_often');
    // (An address that was away for some hours and came back is not new: the registry says so with `pay_to_new_since: null`.)
    const since = seen.pay_to_new_since !== undefined ? seen.pay_to_new_since : seen.pay_to_changes > 0 ? seen.pay_to_unchanged_since : null;
    if (since && now - Date.parse(since) < WEEK) reasons.push('pay_to_new');
    if ((asked.network && !same(networkOf(asked.network), seen.network)) || (asked.asset && !same(asked.asset, seen.asset))) reasons.push('other_payment_option');
    else {
      const beside = (seen.other_pay_to || []).some((other) => other.network === seen.network && same(other.pay_to, asked.payTo));
      if (asks && !asked.payTo) reasons.push('pay_to_not_compared');
      else if (asks && beside) reasons.push('pay_to_also_seen');
      else if (asks && !same(asked.payTo, seen.pay_to)) reasons.push('pay_to_differs');
      const [is, was] = [whole(amount), whole(seen.amount)];
      if (amounts.length && (is === null || was === null)) reasons.push('amount_not_compared');
      else if (amounts.length && is > was) reasons.push('amount_higher');
      compared = true;
    }
  }
  if (!compared && !reasons.includes('other_payment_option') && !(seen && seen.well_formed === false)) reasons.push('no_payment_request');
  const has = (codes) => codes.some((code) => reasons.includes(code));
  return { result: has(PROBLEM) ? 'problem' : has(DIFFERS) ? 'differs' : compared && !has(['amount_not_compared', 'pay_to_not_compared']) ? 'matches' : 'unknown', reasons };
}

/**
 * Reads a passport and asks nobody. -> what it says, or null when it is not good: not signed by the registry, over, or for another address than
 * the one you called. (`checks` in it has the same fields as in the record. It says what was measured, and is no endorsement.)
 */
export async function readPassport(passport, address, { registry = REGISTRY, keys = KEYS, now = Date.now() } = {}) {
  try {
    const bytes = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const read = (text) => JSON.parse(new TextDecoder().decode(bytes(text)));
    const [head, says, signature] = String(passport).trim().split('.');
    const { alg, kid } = read(head);
    if (alg !== 'EdDSA' || !Object.hasOwn(keys, kid)) return null;
    const key = await crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', x: keys[kid] }, { name: 'Ed25519' }, false, ['verify']);
    if (!(await crypto.subtle.verify({ name: 'Ed25519' }, key, bytes(signature), new TextEncoder().encode(`${head}.${says}`)))) return null;
    const claims = read(says);
    const called = new URL(String(address).split('#')[0]).href;
    // (A listing has the address without the values in it: ?city=Paris.)
    const itsOwn = claims.sub === called || claims.sub === called.split('?')[0];
    return claims.iss === registry && itsOwn && claims.exp * 1000 > now && claims.iat * 1000 < now + 300000 ? claims : null;
  } catch {
    return null;
  }
}

export async function checkBeforePaying(address, asked = {}, { registry = REGISTRY, keys = KEYS, now = false, timeout = now ? 12000 : 4000, fetch: ask = globalThis.fetch } = {}) {
  try {
    const url = String(address).split('#')[0];
    // (A passport is of today; whoever wants to know how the service is at this moment asks.)
    const carried = !now && asked && asked.passport ? await readPassport(asked.passport, url, { registry, keys }) : null;
    if (carried) return { ...compare(carried.checks, asked), verdict: null, record: carried, page: carried.page, ticket: null };
    // (An address with values in it, ?city=Paris, is found by what stands before them.)
    const res = await ask(`${registry}/v1/check?url=${encodeURIComponent(url)}${now ? '&now=1' : ''}`, { signal: AbortSignal.timeout(timeout), headers: { accept: 'application/json' } });
    if (!res.ok && res.status !== 400) throw new Error(String(res.status));
    const found = res.ok ? await res.json() : { match: 'none' };
    if (found.match !== 'endpoint') return { result: 'unknown', reasons: ['not_on_record'], verdict: found.verdict || null, record: null, page: null, ticket: null };
    // The record that was checked last. (One address can be listed twice, as an MCP server and as a service that is paid per call: then the
    // one that asks to be paid.)
    const at = (listing) => Date.parse(listing.checks && listing.checks.last_checked) || 0;
    const all = [...found.listings].sort((a, b) => at(b) - at(a));
    const record = all.find((listing) => listing.checks.payment_request && typeof listing.checks.payment_request.well_formed === 'boolean') || all[0];
    // (Of two listings one was looked at. If that was the other one, the latest check of this one stands: two records are never mixed.
    // The verdict is about one of them, and it is not said about which: so it is handed on when there is one.)
    const verdict = (all.length === 1 && found.verdict) || null;
    const look = found.now && found.now.checks && (all.length === 1 || (found.service && found.service.id === record.id)) ? found.now : null;
    const seen = look ? { ...record, checks: look.checks } : record;
    return { ...compare(seen.checks, asked), verdict, record: seen, page: `${registry}/listing/${record.id}`, ticket: found.ticket || null, ...(now ? { looked_at: look ? look.looked_at : null } : {}) };
  } catch {
    return { result: 'unknown', reasons: ['registry_not_reached'], verdict: null, record: null, page: null, ticket: null };
  }
}

/**
 * How it went with a service that was looked up here: 'delivered', 'failed' (no answer, or an error), 'wrong' (something else came) or 'not_used'.
 * It is counted without who sent it, and shows how often the record was right. Never throws. -> whether it was counted
 */
export async function reportOutcome(ticket, outcome, { registry = REGISTRY, timeout = 4000, fetch: ask = globalThis.fetch } = {}) {
  if (!ticket) return false;
  try {
    const res = await ask(`${registry}/v1/outcome`, { method: 'POST', signal: AbortSignal.timeout(timeout), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket, outcome }) });
    return res.ok && (await res.json()).counted === true;
  } catch {
    return false;
  }
}
