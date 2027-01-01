// What the page https://provenbazaar.com/my-servers does in the browser, for the command line: the same two functions, letter for letter. Made by a script: change them there.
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
  const read = (map) => {
    for (const [name, entry] of Object.entries(map)) {
      if (typeof entry === 'string' && web.test(entry)) add(name, entry);
      if (!entry || typeof entry !== 'object') continue;
      const said = ['url', 'serverUrl', 'httpUrl', 'uri', 'endpoint'].map((key) => entry[key]).find((value) => typeof value === 'string' && web.test(value.trim()));
      const line = [entry.command, ...(Array.isArray(entry.args) ? entry.args : [])].filter((part) => typeof part === 'string').join(' ');
      // (A helper that reaches a server elsewhere for a program that cannot: the address stands among its words.)
      const through = /mcp-remote|mcp-proxy|supergateway/.test(line) ? /https?:\/\/[^\s"']+/i.exec(line) : null;
      if (said) add(name, said.trim());
      else if (through) add(name, through[0]);
      else if (line) add(name, '', line.split(' ')[0]);
    }
  };
  const walk = (node, deep) => {
    if (!node || typeof node !== 'object' || deep > 6) return;
    for (const [key, value] of Object.entries(node)) {
      if (/^(mcp[_-]?servers|context_servers|servers|mcp)$/i.test(key) && value && typeof value === 'object') read(Array.isArray(value) ? Object.fromEntries(value.map((one, i) => [(one && one.name) || 'server ' + (i + 1), one])) : value);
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
  // Anything else, line by line: TOML with its headings, commands, a list of addresses.
  let name = '';
  for (const line of text.split('\n')) {
    const head = /^\s*\[+\s*(?:[\w-]+\.)*"?([^"\].]+)"?\s*\]+\s*$/.exec(line);
    if (head) name = head[1];
    const at = /https?:\/\/[^\s"'`<>,)\]]+/i.exec(line);
    const said = /\bmcp\s+add\b.*?([\w.-]+)\s+["']?https?:/.exec(line);
    if (at) add(said ? said[1] : name, at[0]);
  }
  return found;
}

/** What of an address may be sent: never what stands behind a question mark, nor a user name or a password. -> { send, cut } or { why: 'private' | 'key' | 'none' } */
export function sendable(address) {
  let u;
  try { u = new URL(address); } catch { return { why: 'none' }; }
  const host = u.hostname.toLowerCase();
  if (!/^https?:$/.test(u.protocol)) return { why: 'none' };
  if (!host.includes('.') || host.includes(':') || /^\d+(\.\d+){3}$/.test(host) || /\.(local|localhost|internal|intranet|lan|home|corp|test|arpa)$/.test(host)) return { why: 'private' };
  // (A key in a path: letters and digits that take turns, or a long piece with several digits, or capital and small letters and digits mixed. Rather one too many
  // than one too few: what is taken for a key by mistake is only not looked up.)
  const turns = (piece) => (piece.match(/[a-z](?=\d)|\d(?=[a-z])/gi) || []).length;
  const like = (part) => part.split(/[-_.~:]/).some((p) => (p.length >= 8 && turns(p) >= 3) || (p.length >= 12 && /[a-z]/i.test(p) && /\d.*\d.*\d/.test(p))) || (part.length >= 16 && /^[0-9a-f-]+$/i.test(part) && /\d/.test(part)) || (part.length >= 24 && /[a-z]/.test(part) && /[A-Z]/.test(part) && /\d/.test(part));
  let path = u.pathname;
  try { path = decodeURIComponent(path); } catch { /* taken as it is */ }
  if (path.split('/').some(like) || host.split('.').some((label) => label.length >= 16 && like(label))) return { why: 'key' };
  return { send: u.origin + u.pathname, cut: !!(u.search || u.username || u.password) };
}
