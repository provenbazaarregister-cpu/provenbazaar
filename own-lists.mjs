// Where the usual programs keep their list of MCP servers on this computer, and what is read from there. Nothing is sent from here.
// SPDX-License-Identifier: MIT. Copyright (c) 2027 Proven Bazaar.

import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { serversIn, askable } from './servers-in.mjs';

const MOST = 20_000_000; // (the file of Claude Code holds much else)

/** [[program, file], ...] for this computer and the folder one is in. */
export function places({ home = homedir(), here = process.cwd(), platform = process.platform, env = process.env } = {}) {
  const settings = platform === 'win32' ? env.APPDATA || join(home, 'AppData', 'Roaming') : platform === 'darwin' ? join(home, 'Library', 'Application Support') : env.XDG_CONFIG_HOME || join(home, '.config');
  const all = [
    ['Claude Desktop', join(settings, 'Claude', 'claude_desktop_config.json')],
    ['Claude Code', join(home, '.claude.json')],
    ['Cursor', join(home, '.cursor', 'mcp.json')],
    ['VS Code', join(settings, 'Code', 'User', 'mcp.json')],
    ['Windsurf', join(home, '.codeium', 'windsurf', 'mcp_config.json')],
    ['Codex', join(home, '.codex', 'config.toml')],
    ['Gemini CLI', join(home, '.gemini', 'settings.json')],
    ['this folder, .mcp.json', join(here, '.mcp.json')],
    ['this folder, Cursor', join(here, '.cursor', 'mcp.json')],
    ['this folder, VS Code', join(here, '.vscode', 'mcp.json')],
  ];
  const seen = new Set();
  return all.filter(([, file]) => !seen.has(file) && seen.add(file));
}

/**
 * Reads the lists: of these files, or of the usual places. A file that is named and cannot be read is an error; a usual place without a file is none.
 * -> { read: [{ program, file, servers }], servers: [{ name, in, address } or { name, in, why, command }] }; an address can hold a key: it is for this computer alone
 */
export async function ownLists(files = [], where = {}) {
  const read = [];
  const servers = new Map();
  for (const [program, file] of files.length ? files.map((f) => ['', resolve(f)]) : places(where)) {
    let text;
    try {
      if ((await stat(file)).size > MOST) throw new Error('too large');
      text = await readFile(file, 'utf8');
    } catch (e) {
      if (files.length) throw new Error(`${file} could not be read${e && e.code ? ` (${e.code})` : ''}`);
      continue;
    }
    const found = serversIn(text.replace(/^\ufeff/, ''));
    read.push({ program, file, servers: found.length });
    for (const one of found) {
      const { ask, whole, why } = one.address ? askable(one.address) : { why: 'here' };
      const key = ask ? `${ask.host}${whole.replace(/\?.*$/, '')}` : `${why} ${one.name} ${one.command || one.address}`;
      const had = servers.get(key);
      if (had) had.in.push(file);
      else servers.set(key, { name: one.name, in: [file], ...(one.command ? { command: one.command } : {}), ...(ask ? { address: one.address } : { why }) });
    }
  }
  return { read, servers: [...servers.values()] };
}
