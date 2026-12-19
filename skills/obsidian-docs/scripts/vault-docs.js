#!/usr/bin/env node
// Sobe o servidor MCP do vault com o primeiro Python que roda de verdade. O plugin.json
// chamava python3 direto, e no Windows o python3 costuma ser o atalho da Microsoft Store,
// que sai com 9009 sem rodar nada; o instalador do python.org deixa so python ou py.
const { spawn, spawnSync } = require('node:child_process');
const path = require('node:path');
const { PYTHONS } = require('../../../hooks/vault-rules.js');

const SERVIDOR = path.join(__dirname, 'servidor_vault.py');
const SONDA = 'import sys; sys.exit(sys.version_info < (3, 9))'; // o servidor pede 3.9+

function escolherPython(candidatos = PYTHONS) {
  return candidatos.find((python) => {
    const [cmd, ...args] = [].concat(python);
    return spawnSync(cmd, [...args, '-c', SONDA], { stdio: 'ignore', timeout: 10000 }).status === 0;
  });
}

module.exports = { escolherPython };

if (require.main === module) {
  const python = escolherPython();
  if (!python) {
    console.error(`vault-docs: nenhum Python 3.9+ que rode entre ${PYTHONS.join(', ')}; instale o Python e reinicie a sessao`);
    process.exit(1);
  }
  const [cmd, ...args] = [].concat(python);
  const filho = spawn(cmd, [...args, SERVIDOR, ...process.argv.slice(2)], { stdio: 'inherit' });
  for (const sinal of ['SIGINT', 'SIGTERM']) process.on(sinal, () => filho.kill(sinal));
  filho.on('exit', (codigo) => process.exit(codigo ?? 1));
}
