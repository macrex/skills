#!/usr/bin/env node
'use strict';
// Checagem do hook do grill, rodado por stdin como o Claude Code faz, com CLAUDE_CONFIG_DIR e
// CLAUDE_PROJECT_DIR numa pasta temporaria, para os settings.json da maquina nao contarem:
//   1. sem opcao nenhuma, ou com cli ou um valor desconhecido, o grilling passa calado: o
//      padrao e o fluxo de sempre do usuario;
//   2. perguntar: o grilling com e sem o prefixo `mattpocock-skills:` recebe a instrucao de
//      perguntar o canal (cita o AskUserQuestion e a grill-tela), sem decidir permissao;
//   3. tela e painel: recebem a instrucao neutra de conduzir o grill pela grill-tela, sem perguntar
//      e sem prometer que o plugin publica a rodada (o mod diz isso no grill da /faz, com a frase
//      que o hook nomeia, conferida no nucleo.ts); a regra dos
//      outros harnesses e a de tela, e cita o bloco <grill-canal> no lugar dos settings.json;
//   4. a opcao do plugin ganha de GRILL_CANAL; sem a opcao, GRILL_CANAL decide;
//   5. sem env, o pluginConfigs do settings.json decide; corrompido vale cli;
//   6. ligado, outra skill, JSON invalido, stdin vazio e `{}` passam calados, com status 0;
//   7. `regra` imprime a regra do modo para o AGENTS.md entre tags (perguntar por padrao),
//      recusa cli, e importado o modulo so exporta; cada opcao do canal no plugin.json e um modo
//      do hook.
//
//   node hooks/teste-grill-canal.js

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const hook = path.join(__dirname, 'grill-canal.js');
const casa = fs.mkdtempSync(path.join(os.tmpdir(), 'grill-canal-'));
process.on('exit', () => fs.rmSync(casa, { recursive: true, force: true }));
const base = { ...process.env, CLAUDE_CONFIG_DIR: casa, CLAUDE_PROJECT_DIR: casa };
delete base.CLAUDE_PLUGIN_OPTION_GRILL_CANAL;
delete base.GRILL_CANAL;

const { INSTRUCAO, REGRA, PROMOCAO, canal } = require('./grill-canal.js');
const rodar = (entrada, env = {}, args = []) =>
  spawnSync(process.execPath, [hook, ...args], { input: entrada, encoding: 'utf8', env: { ...base, ...env } });
const skill = (nome) => JSON.stringify({ tool_name: 'Skill', tool_input: { skill: nome } });
const injeta = (r, modo) => {
  assert.strictEqual(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout).hookSpecificOutput;
  assert.strictEqual(o.hookEventName, 'PreToolUse');
  assert.strictEqual(o.additionalContext, INSTRUCAO[modo]);
  assert.ok(!('permissionDecision' in o), 'o hook nao decide permissao');
};
const calado = (r, porque) => {
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.stdout, '', `deveria calar: ${porque}`);
};
const settings = (valor) =>
  fs.writeFileSync(path.join(casa, 'settings.json'),
    JSON.stringify({ pluginConfigs: { 'macrex-skills@macrex': { options: { vault: '', grill_canal: valor } } } }));
const opcao = (v) => ({ CLAUDE_PLUGIN_OPTION_GRILL_CANAL: v });

// os textos de cada modo
assert.match(INSTRUCAO.perguntar, /AskUserQuestion/);
assert.match(INSTRUCAO.perguntar, /grill-tela/);
assert.match(INSTRUCAO.painel, /painel Faz do herdr-app/);
// tela e painel sao neutros: mandam conduzir pela grill-tela, o que serve a qualquer grill, e nao
// prometem o que so o mod do plugin faz, e so no grill da /faz (ele o diz no resultado da skill ou do
// marco grill, com a frase PROMOCAO, que o hook nomeia e o mod escreve)
for (const modo of ['tela', 'painel']) {
  assert.match(INSTRUCAO[modo], /sem perguntar o canal, invoque a skill grill-tela e conduza o grill por ela/);
  assert.ok(INSTRUCAO[modo].includes(`salvo se o resultado desta chamada, ou o do marco grill da /faz, disser "${PROMOCAO}"`), `${modo}: a excecao nomeia a promocao do mod`);
  for (const promessa of ['o plugin a publica', 'o plugin a leva', 'devolve a chamada sem respostas']) {
    assert.ok(!INSTRUCAO[modo].includes(promessa), `${modo}: o hook nao promete "${promessa}", que so o mod faz`);
  }
}
assert.ok(fs.readFileSync(path.join(__dirname, 'painel', 'features', 'nucleo.ts'), 'utf8').includes(`const PUBLICA = '${PROMOCAO}'`), 'o mod promove com a frase que o hook nomeia');
// com a opcao em painel, o pedido "na tela" nao tem marco: o agente passa a URL
assert.match(INSTRUCAO.painel, /Pediu a tela para este grill da \/faz\? Nao ha marco para isso/);
assert.match(INSTRUCAO.perguntar, /CLI \(como de costume\) ou tela/, 'o perguntar segue oferecendo so CLI ou tela');
// a configuracao que o pedido do usuario nunca muda e a de cada harness: os settings.json so existem
// no Claude Code, e nos outros ela e o bloco <grill-canal>
for (const modo of ['perguntar', 'tela', 'painel']) {
  assert.match(INSTRUCAO[modo], /nunca mude a opcao do canal, os settings\.json nem a variavel GRILL_CANAL/);
  assert.match(REGRA[modo], /nunca mude o bloco <grill-canal> nem a variavel GRILL_CANAL/);
  assert.ok(!REGRA[modo].includes('settings.json'), `a regra ${modo} dos outros harnesses nao cita os settings.json`);
}

// 1. cli por padrao
calado(rodar(skill('grilling')), 'sem opcao nenhuma');
calado(rodar(skill('mattpocock-skills:grilling')), 'sem opcao nenhuma, com prefixo');
for (const v of ['cli', '', 'qualquer', 'true']) calado(rodar(skill('grilling'), opcao(v)), `opcao ${v}`);

// 2 e 3. perguntar e tela
for (const nome of ['grilling', 'mattpocock-skills:grilling']) {
  injeta(rodar(skill(nome), opcao('perguntar')), 'perguntar');
  injeta(rodar(skill(nome), opcao('tela')), 'tela');
  injeta(rodar(skill(nome), opcao('painel')), 'painel');
}
injeta(rodar(skill('grilling'), opcao(' Tela ')), 'tela');

// 4. opcao e GRILL_CANAL
calado(rodar(skill('grilling'), { ...opcao('cli'), GRILL_CANAL: 'tela' }), 'a opcao cli ganha da variavel');
injeta(rodar(skill('grilling'), { ...opcao('perguntar'), GRILL_CANAL: 'tela' }), 'perguntar');
injeta(rodar(skill('grilling'), { GRILL_CANAL: 'tela' }), 'tela');
calado(rodar(skill('grilling'), { GRILL_CANAL: 'cli' }), 'GRILL_CANAL=cli');

// 5. settings.json
settings('perguntar');
injeta(rodar(skill('grilling')), 'perguntar');
settings('tela');
injeta(rodar(skill('grilling')), 'tela');
settings('cli');
calado(rodar(skill('grilling')), 'settings.json com cli');
injeta(rodar(skill('grilling'), opcao('perguntar')), 'perguntar');
fs.writeFileSync(path.join(casa, 'settings.json'), '{corrompido');
calado(rodar(skill('grilling')), 'settings.json corrompido');

// 6. ligado, o resto passa calado
for (const entrada of [skill('tdd'), skill('mattpocock-skills:tdd'), skill('grill-tela'), 'isso nao e json', '', '{}']) {
  calado(rodar(entrada, opcao('tela')), entrada);
}

// 7. regra para o AGENTS.md
let r = rodar('', {}, ['regra']);
assert.strictEqual(r.status, 0);
assert.strictEqual(r.stdout, `<grill-canal>\n${REGRA.perguntar}\n</grill-canal>\n`);
r = rodar('', {}, ['regra', 'tela']);
assert.strictEqual(r.stdout, `<grill-canal>\n${REGRA.tela}\n</grill-canal>\n`);
r = rodar('', {}, ['regra', 'painel']);
assert.strictEqual(r.stdout, `<grill-canal>\n${REGRA.tela}\n</grill-canal>\n`, 'nos outros harnesses, painel vale tela');
r = rodar('', {}, ['regra', 'cli']);
assert.strictEqual(r.status, 1, 'regra cli e recusada: cli e nao ter a regra');
for (const modo of ['perguntar', 'tela']) {
  assert.match(REGRA[modo], /grill-tela/);
  assert.ok(!REGRA[modo].includes('AskUserQuestion'), 'a regra vale para harness sem AskUserQuestion');
}
assert.deepStrictEqual(['perguntar', 'pergunta', 'tela', 'navegador', 'browser', 'painel', 'cli', '', null, 'x'].map(canal),
  ['perguntar', 'perguntar', 'tela', 'tela', 'tela', 'painel', 'cli', 'cli', 'cli', 'cli']);
// as opcoes do canal no plugin.json sao os modos do hook, sem sinonimo nem valor que vire cli
const { userConfig } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '.claude-plugin', 'plugin.json'), 'utf8'));
for (const v of userConfig.grill_canal.options) assert.strictEqual(canal(v), v, `a opcao ${v} do plugin.json e um modo do hook`);

console.log('hook do grill ok: cli por padrao, perguntar, tela e painel injetam a instrucao do modo, opcao, GRILL_CANAL e settings.json decidem, e a regra sai para o AGENTS.md');
