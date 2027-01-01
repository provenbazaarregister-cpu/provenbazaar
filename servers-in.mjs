// What the page https://provenbazaar.com/my-servers does in the browser, for the command line: the same functions, letter for letter. Made by a script: change them there.
// SPDX-License-Identifier: MIT. Copyright (c) 2027 Proven Bazaar.

/** The MCP servers that a text names: the settings of a program (JSON, also with remarks; TOML), commands, or plain addresses. -> [{ name, address }], and [{ name, command }] for one that runs on this computer */
export function serversIn(text) {
  const found = [];
  const seen = new Set();
  const add = (name, address, command) => {
    const key = address || name + ' ' + command;
    if (seen.has(key)) return;
    seen.add(key);
    found.push(address ? { name: String(name).slice(0, 80), address } : { name: String(name).slice(0, 80), command: String(command).slice(0, 80) });
  };
  const web = /^https?:\/\/\S+$/i;
  const lists = /^(mcp[_-]?servers|context_servers|servers|mcp)$/i;
  // (A helper that reaches a server elsewhere for a program that cannot: the address stands among its words.)
  const helper = /mcp-remote|mcp-proxy|supergateway/;
  const read = (map) => {
    for (const [name, entry] of Object.entries(map)) {
      if (typeof entry === 'string' && web.test(entry)) add(name, entry);
      if (!entry || typeof entry !== 'object') continue;
      const said = ['url', 'serverUrl', 'httpUrl', 'uri', 'endpoint'].map((key) => entry[key]).find((value) => typeof value === 'string' && web.test(value.trim()));
      const line = [entry.command, ...(Array.isArray(entry.args) ? entry.args : [])].filter((part) => typeof part === 'string').join(' ');
      const through = helper.test(line) ? /https?:\/\/[^\s"']+/i.exec(line) : null;
      if (said) add(name, said.trim());
      else if (through) add(name, through[0]);
      else if (line) add(name, '', line.split(' ')[0]);
    }
  };
  const walk = (node, deep) => {
    if (!node || typeof node !== 'object' || deep > 6) return;
    for (const [key, value] of Object.entries(node)) {
      if (lists.test(key) && value && typeof value === 'object') read(Array.isArray(value) ? Object.fromEntries(value.map((one, i) => [(one && one.name) || 'server ' + (i + 1), one])) : value);
      walk(value, deep + 1);
    }
  };
  // JSON, also with remarks and with a comma too many, and also when somebody took the outer braces off.
  const tidy = text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[^]*?\*\//g, (all, quoted) => quoted || '').replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (all, quoted) => quoted || '');
  for (const form of [tidy, '{' + tidy.trim().replace(/,$/, '') + '}']) {
    let data = null;
    try { data = JSON.parse(form); } catch { continue; }
    if (Array.isArray(data)) data = { servers: data.map((one) => (typeof one === 'string' ? { url: one } : one)) };
    if (!data || typeof data !== 'object') continue;
    walk(data, 0);
    if (!found.length) read(data);
    if (!found.length) read({ server: data });
    return found; // (settings that could be read and name no server: an address elsewhere in them is none)
  }
  // Anything else, line by line: TOML, of which only the headings of the lists count ([mcp_servers.docs], and not [mcp_servers.docs.env]); JSON that does not hold together, by the same words
  // as above; commands; and lines that are nothing but an address. An address anywhere else is somebody's own business.
  let name = '';
  let within = true;
  for (const line of text.split('\n')) {
    if (/^\s*(#|\/\/)/.test(line)) continue;
    const head = /^\s*\[+([^\]]+)\]+\s*(#.*)?$/.exec(line);
    if (head && !/[,:{]|^\s*"?https?/.test(head[1])) {
      const parts = (head[1].match(/"[^"]*"|'[^']*'|[^.\s]+/g) || []).map((part) => part.replace(/["']/g, ''));
      within = parts.length === 2 && lists.test(parts[0]);
      name = parts[1] || '';
      continue;
    }
    if (!within) continue;
    const said = /\bmcp\s+add\b.*?([\w.-]+)\s+["']?(https?:\/\/[^\s"'`<>,)\]]+)/i.exec(line);
    const keyed = /(?:^|[\s"'{,])(?:url|serverUrl|httpUrl|uri|endpoint)["']?\s*[:=]\s*["']?(https?:\/\/[^\s"'`<>,)\]]+)/.exec(line);
    const through = helper.test(line) ? /https?:\/\/[^\s"'`<>,)\]]+/i.exec(line) : null;
    const alone = /^[\s"'`<(*\[-]*(https?:\/\/[^\s"'`<>,)\]]+)/i.exec(line);
    if (said) add(said[1], said[2]);
    else if (keyed) add(name, keyed[1]);
    else if (through) add(name, through[0]);
    else if (alone) add(name, alone[1]);
  }
  return found;
}

/** Twelve bits worked out from what stands behind the host in an address, as three characters: one path in 4,096 has the same. */
export function markOf(rest) {
  let h = 0x811c9dc5;
  for (let i = 0; i < rest.length; i++) h = Math.imul(h ^ rest.charCodeAt(i), 0x01000193);
  return ((h ^ (h >> 16)) & 0xfff).toString(16).padStart(3, '0');
}

/** What may be asked about an address: the name of its host, and the marks of the rest. -> { ask: { host, marks }, shown, whole } (shown and whole are for this computer alone), or { why: 'private' | 'key' | 'none' } */
export function askable(address) {
  let u;
  try { u = new URL(address); } catch { return { why: 'none' }; }
  if (!/^https?:$/.test(u.protocol)) return { why: 'none' };
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') || host.includes(':') || /^\d+(\.\d+){3}$/.test(host) || /(^|\.)(local|localhost|localdomain|internal|intranet|lan|home|corp|private|test|arpa|fritz\.box|ts\.net|nip\.io|sslip\.io)$/.test(host)) return { why: 'private' };
  // (A key in the name of a host: letters and digits that take turns, many digits in a long piece, or a long piece without vowels. Rather one too many than one too few.)
  const odd = (piece) => (piece.length >= 5 && (piece.match(/[a-z](?=\d)|\d(?=[a-z])/g) || []).length >= 3) || (piece.length >= 12 && /\d.*\d.*\d/.test(piece)) || (piece.length >= 10 && (piece.match(/[aeiouy]/g) || []).length < piece.length / 6);
  if (host.split(/[.-]/).some(odd)) return { why: 'key' };
  const path = u.pathname.replace(/\/+$/, '');
  return { ask: { host: u.host.toLowerCase().replace(/\.(?=:|$)/, ''), marks: [...new Set([path + u.search, path].map(markOf))] }, shown: u.origin + u.pathname, whole: path + u.search };
}

/** Of what is listed on that host, the one at this address. */
export function sameOne(listings, whole) {
  const rest = (address) => { try { const u = new URL(address); return u.pathname.replace(/\/+$/, '') + u.search; } catch { return null; } };
  return listings.find((one) => rest(one.endpoint) === whole) || listings.find((one) => rest(one.endpoint) === whole.replace(/\?.*$/, '')) || null;
}
