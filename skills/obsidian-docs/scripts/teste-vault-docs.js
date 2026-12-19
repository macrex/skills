// Auto-teste do lancador do vault-docs: node skills/obsidian-docs/scripts/teste-vault-docs.js
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const { escolherPython } = require('./vault-docs.js');

// o ausente e o atalho da Microsoft Store, que sai com 9009, ficam para tras
const store = ['python', '-c', 'raise SystemExit(9009)'];
assert.deepStrictEqual(escolherPython(['comando-que-nao-existe', store, 'python']), 'python');
assert.strictEqual(escolherPython(['comando-que-nao-existe', store]), undefined);
console.log('ok: pula o ausente e o atalho da Store');

const inicio = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
const r = spawnSync(process.execPath, [path.join(__dirname, 'vault-docs.js'), '--vault', os.tmpdir()], { input: inicio + '\n', encoding: 'utf8', timeout: 30000 });
assert.strictEqual(r.status, 0, r.stderr);
assert.strictEqual(JSON.parse(r.stdout.split('\n')[0]).result.serverInfo.name, 'vault-docs', r.stdout);
console.log('ok: o lancador sobe o servidor e responde ao initialize');
