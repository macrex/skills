#!/usr/bin/env node
'use strict';
// Checagem do hooks/tokens-do-transcript.js, rodado por stdin como o painel faz, com o
// CLAUDE_CONFIG_DIR numa pasta temporaria com transcripts de exemplo:
//   1. a mesma resposta em varias linhas (um bloco cada) conta uma vez, e a linha cortada fica de fora;
//   2. agentes soma so os arquivos deles; sem agentes, a sessao e os sub-agentes fora do fora; os
//      agentes de workflow (subagents/workflows/<runId>/) valem como os outros, e o journal.jsonl fica fora;
//   3. janelas soma so as respostas dentro delas, a que cai em duas uma vez so;
//   4. a leva com duas sessoes, cada uma numa pasta de projeto, soma as duas;
//   5. a sessao ausente, ou o agente sem arquivo, deixa a chave de fora; o stdin ilegivel sai com erro.
//
//   node hooks/teste-tokens-do-transcript.js

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, 'tokens-do-transcript.js');
const casa = fs.mkdtempSync(path.join(os.tmpdir(), 'tokens-do-transcript-'));
process.on('exit', () => fs.rmSync(casa, { recursive: true, force: true }));

const { respostas, somar } = require('./tokens-do-transcript.js');
const T = (s) => Date.parse(`2026-12-01T10:00:${String(s).padStart(2, '0')}Z`);
// uma resposta do modelo no segundo s, com n tokens espalhados pelas quatro contagens, em `blocos` linhas
const resposta = (id, s, n, blocos = 1) =>
  Array.from({ length: blocos }, (_, i) =>
    JSON.stringify({
      type: 'assistant',
      timestamp: new Date(T(s)).toISOString(),
      requestId: `req_${id}`,
      message: { id: `msg_${id}`, model: 'claude-opus-5-5', usage: { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: n - 6, cache_creation_input_tokens: 3 } },
      apiBlockIndex: i,
    })
  );
const gravar = (arquivo, linhas) => {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, linhas.join('\n'));
};
const projetos = path.join(casa, 'projects');
gravar(path.join(projetos, 'D--ws-a', 's1.jsonl'), [
  JSON.stringify({ type: 'user', timestamp: new Date(T(0)).toISOString(), message: { content: 'oi' } }),
  ...resposta('p1', 1, 1000, 3),
  ...resposta('p2', 20, 500),
  '{"type":"assistant","message":{"usage":{"input_tokens":99',
]);
gravar(path.join(projetos, 'D--ws-a', 's1', 'subagents', 'agent-a1.jsonl'), [...resposta('a1x', 5, 40000, 2), ...resposta('a1y', 30, 2000)]);
gravar(path.join(projetos, 'D--ws-a', 's1', 'subagents', 'agent-a2.jsonl'), resposta('a2x', 10, 300));
fs.writeFileSync(path.join(projetos, 'D--ws-a', 's1', 'subagents', 'agent-a2.meta.json'), '{}');
// a sessao s3 com os agentes de um workflow, um nivel abaixo, e o journal do run, que nao e de agente
gravar(path.join(projetos, 'D--ws-a', 's3.jsonl'), resposta('p4', 11, 50));
gravar(path.join(projetos, 'D--ws-a', 's3', 'subagents', 'agent-a3.jsonl'), resposta('a3x', 11, 70));
const run = path.join(projetos, 'D--ws-a', 's3', 'subagents', 'workflows', 'wf_1');
gravar(path.join(run, 'agent-w1.jsonl'), resposta('w1x', 12, 600, 2));
gravar(path.join(run, 'agent-w2.jsonl'), resposta('w2x', 13, 400));
gravar(path.join(run, 'journal.jsonl'), resposta('jx', 14, 99999));
// a segunda sessao da leva, depois do cd, em outra pasta de projeto
gravar(path.join(projetos, 'D--ws-a-hooks', 's2.jsonl'), resposta('p3', 40, 7000));

const rodar = (entrada, env = {}) => spawnSync(process.execPath, [script], { input: entrada, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: casa, ...env } });
const medir = (sessoes, consultas) => {
  const r = rodar(JSON.stringify({ sessoes, consultas }));
  assert.strictEqual(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

// 1. as linhas de um bloco cada sao uma resposta, e a cortada sai
const lidas = respostas(fs.readFileSync(path.join(projetos, 'D--ws-a', 's1.jsonl'), 'utf8'));
assert.deepStrictEqual(lidas.map((r) => [r.id, r.em, r.tokens]), [['msg_p1|req_p1', T(1), 1000], ['msg_p2|req_p2', T(20), 500]]);
assert.strictEqual(somar([], { chave: 'x' }), undefined);

// 2 e 3. agentes, fora e janelas
assert.deepStrictEqual(
  medir(['s1'], [
    { chave: 'tudo' },
    { chave: 'a1', agentes: ['a1'] },
    { chave: 'a1 e a2', agentes: ['a1', 'a2'] },
    { chave: 'sem a1', fora: ['a1'] },
    { chave: 'janela', fora: ['a1'], janelas: [[T(0), T(15)]] },
    { chave: 'duas janelas', janelas: [[T(0), T(6)], [T(5), T(25)]] },
    { chave: 'a1 na janela', agentes: ['a1'], janelas: [[T(25), T(35)]] },
  ]),
  { tudo: 43800, a1: 42000, 'a1 e a2': 42300, 'sem a1': 1800, janela: 1300, 'duas janelas': 41800, 'a1 na janela': 2000 }
);

// 4. as duas sessoes da leva, em pastas de projeto diferentes
assert.deepStrictEqual(medir(['s1', 's2'], [{ chave: 'leva', fora: ['a1', 'a2'] }, { chave: 'depois', janelas: [[T(35), T(45)]] }]), { leva: 8500, depois: 7000 });

// os agentes do workflow valem como os outros sub-agentes, pelo agentId do nome, em agentes e em fora
assert.deepStrictEqual(
  medir(['s3'], [
    { chave: 'workflow', agentes: ['w1', 'w2'] },
    { chave: 'w1 na janela', agentes: ['w1'], janelas: [[T(12), T(12)]] },
    { chave: 'sem o workflow', fora: ['w1', 'w2'] },
    { chave: 'tudo' },
  ]),
  { workflow: 1000, 'w1 na janela': 600, 'sem o workflow': 120, tudo: 1120 }
);

// 5. sem arquivo nao ha medida; a pasta de config sem projects tambem; o stdin ilegivel falha
assert.deepStrictEqual(medir(['nenhuma'], [{ chave: 'x' }]), {});
assert.deepStrictEqual(medir(['s1'], [{ chave: 'sem arquivo', agentes: ['a9'] }, { chave: 'a2', agentes: ['a2'] }]), { a2: 300 });
const vazia = fs.mkdtempSync(path.join(os.tmpdir(), 'tokens-vazia-'));
process.on('exit', () => fs.rmSync(vazia, { recursive: true, force: true }));
const semProjetos = rodar(JSON.stringify({ sessoes: ['s1'], consultas: [{ chave: 'x' }] }), { CLAUDE_CONFIG_DIR: vazia });
assert.strictEqual(semProjetos.status, 0, semProjetos.stderr);
assert.strictEqual(semProjetos.stdout, '{}');
assert.notStrictEqual(rodar('nao e json').status, 0);

console.log('tokens-do-transcript: ok');
