import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));

test('the manifests of the plugin say the same: one name, one version, one address, and nothing that runs', () => {
  const open = read('plugin.json');
  const claude = read('.claude-plugin/plugin.json');
  for (const key of ['name', 'version', 'description', 'homepage', 'repository', 'license']) assert.equal(claude[key], open[key], key);
  const ours = read('mcp.json').mcpServers['proven-bazaar'];
  assert.equal(ours.type, 'streamable-http');
  assert.equal(ours.url, 'https://provenbazaar.com/mcp');
  assert.equal(claude.mcpServers['proven-bazaar'].url, ours.url);
  for (const manifest of [open, claude]) assert.ok(!('hooks' in manifest) && !('commands' in manifest));
  for (const path of ['.claude-plugin/marketplace.json', '.agents/plugins/marketplace.json']) {
    const { name, plugins } = read(path);
    assert.equal(name, 'proven-bazaar');
    assert.deepEqual(plugins.map((one) => one.name), ['proven-bazaar']);
  }
});

test('every skill has the name of its folder and says when to use it', () => {
  for (const folder of readdirSync(new URL('../skills/', import.meta.url))) {
    const text = readFileSync(new URL(`../skills/${folder}/SKILL.md`, import.meta.url), 'utf8');
    assert.match(text, new RegExp(`^---\\nname: ${folder}\\ndescription: "[^"\\n]{60,1024}"\\n---\\n`));
    assert.match(text, /Use it /);
  }
});
