#!/usr/bin/env node
'use strict';
// Checagem do esqueleto do workflow da leva (references/workflow-tickets.md), com dubles de agent,
// parallel, phase e log no lugar do harness:
//   1. o bloco js compila como corpo de funcao assincrona, como a ferramenta Workflow o roda;
//   2. tudo verde: uma conciliacao por onda, que pousa sem a rapida o branch que ja traz a ponta,
//      resolve o conflito que sobra e guarda os parados; a excecao do pouso so na onda de um ticket;
//      as notes e os arquivos dos bloqueadores chegam ao prompt do ticket da onda seguinte, os outros
//      entregues so pelo numero, e o preambulo leva a ele a tdd e a regra da versao;
//   3. o ticket que a conciliacao recusa para, com os que dependem dele;
//   4. o ticket vermelho no portao chega a conciliacao como parado, com a worktree dele; o dependente
//      para, e o independente segue na onda seguinte; o vermelho passa por dois reparos, nem mais;
//   5. o vermelho de antes da onda para o workflow sem entregues;
//   6. sem worktrees, os tickets rodam em cadeia, sem conciliacao, e o primeiro vermelho para o workflow;
//   7. o bloqueio inexistente e o ciclo em bloqueadoPor vao em pendentes, com o motivo;
//   8. a retomada semeia os entregues so com o n e as notas, e o workflow comeca do que falta;
//   9. nenhum prompt entrega os comandos de verificacao ligados por && nem cita o nome de uma
//      constante do esqueleto, e todos dizem que o marco ausente se dispensa e o recusado se corrige,
//      com as palavras da referencia do Claude Code.
//
//   node skills/faz/scripts/teste-esqueleto.js [caminho do workflow-tickets.md]

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const arquivo = process.argv[2] || path.join(__dirname, '..', 'references', 'workflow-tickets.md');
const md = fs.readFileSync(arquivo, 'utf8').replace(/\r\n/g, '\n');
const bloco = /```js\n([\s\S]*?)\n```/.exec(md)[1];
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
// o meta sai do export, e os tickets do cenario entram no lugar do exemplo
const corpo = (tickets, worktrees = true, semente = []) => bloco
  .replace('export const meta', 'const meta')
  .replace(/const TICKETS = \[[\s\S]*?\n\]/, `const TICKETS = ${JSON.stringify(tickets)}`)
  .replace('const WORKTREES = true', `const WORKTREES = ${worktrees}`)
  .replace('const entregues = []', `const entregues = ${JSON.stringify(semente)}`);

const T = (n, bloqueadoPor = []) => ({ n, ticket: `T${n}`, dica: '', bloqueadoPor });
const verde = (n) => ({ ticket: `T${n}`, done: true, testsPass: true, checksPass: true, tests: '3/3', files: [`f${n}`], notes: `notas ${n}`, blockers: '', worktree: `/wt/${n}` });
const ns = (xs) => xs.map((x) => x.n).join();

// roda o esqueleto com os tickets do cenario: o agente de cada ticket devolve verde, menos os
// vermelhos; a conciliacao devolve o que o cenario decide sobre a lista que recebeu
async function rodar(tickets, { conciliacao, vermelhos = [], worktrees = true, semente = [] }) {
  const chamadas = [];
  const rotulos = [];
  const prompts = {};
  let k = 0;
  const agent = async (prompt, opts) => {
    rotulos.push(opts.label);
    const [tipo, n] = opts.label.split(' ');
    if (tipo === 'ticket') prompts[n] = prompt;
    if (tipo === 'ticket' || tipo === 'reparo') return vermelhos.includes(n) ? { ...verde(n), testsPass: false, blockers: `falha em ${n}` } : verde(n);
    assert.strictEqual(tipo, 'conciliacao', `label inesperado: ${opts.label}`);
    const lista = [...prompt.matchAll(/^- ticket (\S+):/gm)].map((m) => m[1]);
    chamadas.push({ prompt, lista, parados: (/^Parados da onda: (.*)$/m.exec(prompt) || [])[1] });
    return { conciliados: [], recusados: [], testsPass: true, checksPass: true, tests: 'ok', ponta: `p${++k}`, notes: '', ...conciliacao(lista) };
  };
  const parallel = async (fns) => Promise.all(fns.map((f) => f()));
  const ret = await new AsyncFunction('agent', 'parallel', 'phase', 'log', corpo(tickets, worktrees, semente))(agent, parallel, () => {}, () => {});
  return { ret, chamadas, rotulos, prompts };
}

(async () => {
  new AsyncFunction('agent', 'parallel', 'phase', 'log', corpo([]));
  console.log('ok 1: o bloco compila');

  {
    const { ret, chamadas, prompts } = await rodar([T('01'), T('02'), T('03', ['01'])], { conciliacao: (lista) => ({ conciliados: lista }) });
    assert.strictEqual(ns(ret.entregues), '01,02,03');
    assert.ok(prompts['03'].includes('notas 01') && prompts['03'].includes('Arquivos: f01'), 'as notes e os arquivos do bloqueador chegam ao ticket da onda seguinte');
    assert.ok(!prompts['03'].includes('notas 02') && prompts['03'].includes('sem que ele dependa: 02 (git log leva/<slug>)'), 'o entregue de que ele nao depende vai so pelo numero');
    assert.ok(prompts['01'].includes('(nada de que ele dependa)') && !prompts['01'].includes('sem que ele dependa'), 'na primeira onda, nada entregue');
    assert.ok(prompts['01'].includes('Invoque a skill <nome da tdd no localizador>'), 'o ticket se constroi pela tdd do Matt');
    assert.ok(prompts['03'].includes('versao do projeto'), 'o preambulo leva a regra da versao ao agente do ticket');
    assert.strictEqual(ret.parados.length, 0);
    assert.strictEqual(chamadas.length, 2, 'uma conciliacao por onda');
    for (const { prompt } of chamadas) {
      assert.ok(prompt.includes('merge-base --is-ancestor HEAD <branch>'), 'o pouso confere se o branch ja traz a ponta');
      assert.ok(prompt.includes('resolva os conflitos voce mesmo'), 'a conciliacao resolve o conflito que sobra');
      assert.ok(prompt.includes('branch -m leva/<slug>-<n> parado/<slug>-<n>'), 'a conciliacao guarda o branch dos parados');
    }
    assert.ok(!chamadas[0].prompt.includes('Com o unico ticket da onda'), 'a onda de dois tickets roda a inteira');
    assert.ok(chamadas[1].prompt.includes('Com o unico ticket da onda pousado no caso do ancestral'), 'a onda de um ticket so roda o que o portao deixou de fora');
    console.log('ok 2: tudo verde');
  }

  {
    const { ret } = await rodar([T('01'), T('02'), T('03', ['02'])], {
      conciliacao: (lista) => ({ conciliados: lista.filter((n) => n !== '02'), recusados: lista.filter((n) => n === '02') }),
    });
    assert.strictEqual(ns(ret.entregues), '01');
    assert.strictEqual(ns(ret.parados), '02,03');
    console.log('ok 3: o recusado para, com o dependente');
  }

  {
    const { ret, chamadas, rotulos } = await rodar([T('01'), T('02'), T('03', ['02']), T('04', ['01'])], { vermelhos: ['02'], conciliacao: (lista) => ({ conciliados: lista }) });
    assert.strictEqual(ns(ret.entregues), '01,04');
    assert.deepStrictEqual(rotulos.filter((l) => / 02/.test(l)), ['ticket 02', 'reparo 02 (1)', 'reparo 02 (2)'], 'dois reparos, nem mais');
    assert.deepStrictEqual(rotulos.filter((l) => / 01/.test(l)), ['ticket 01'], 'o verde nao passa por reparo');
    assert.strictEqual(ns(ret.parados), '02,03');
    assert.deepStrictEqual(chamadas[0].lista, ['01']);
    assert.strictEqual(chamadas[0].parados, 'ticket 02 (leva/<slug>-02, em /wt/02).');
    assert.strictEqual(chamadas[1].parados, 'nenhum.');
    console.log('ok 4: o vermelho no portao chega a conciliacao como parado');
  }

  {
    const { ret } = await rodar([T('01'), T('02'), T('03', ['01'])], { conciliacao: () => ({ testsPass: false }) });
    assert.strictEqual(ret.parou && ret.parou.onda, 1);
    assert.strictEqual(ret.entregues.length, 0);
    console.log('ok 5: o vermelho de antes da onda para o workflow');
  }

  {
    const { ret, chamadas, prompts } = await rodar([T('01'), T('02'), T('03')], { worktrees: false, vermelhos: ['02'], conciliacao: (lista) => ({ conciliados: lista }) });
    assert.strictEqual(ns(ret.entregues), '01');
    assert.strictEqual(ns(ret.parados), '02');
    assert.deepStrictEqual(ret.pendentes, [{ n: '03', motivo: 'o workflow parou no ticket 02' }]);
    assert.strictEqual(ret.parou && ret.parou.ticket, '02');
    assert.strictEqual(ret.branch, '', 'sem worktrees nao ha branch da leva');
    assert.strictEqual(chamadas.length, 0, 'sem worktrees nao ha conciliacao');
    assert.ok(prompts['02'].includes('notas 01'), 'sem worktrees nao ha git log: as notas de todos vao');
    console.log('ok 6: sem worktrees, o primeiro vermelho para a cadeia');
  }

  {
    const { ret } = await rodar([T('01'), T('02', ['99']), T('03', ['04']), T('04', ['03'])], { conciliacao: (lista) => ({ conciliados: lista }) });
    assert.strictEqual(ns(ret.entregues), '01');
    assert.strictEqual(ret.parou, null);
    assert.deepStrictEqual(ret.pendentes, [
      { n: '02', motivo: 'bloqueio inexistente: 99' },
      { n: '03', motivo: 'espera 04, que nunca fecha: ciclo em bloqueadoPor' },
      { n: '04', motivo: 'espera 03, que nunca fecha: ciclo em bloqueadoPor' },
    ]);
    console.log('ok 7: bloqueio inexistente e ciclo vao em pendentes');
  }

  {
    const { ret, rotulos, prompts } = await rodar([T('01'), T('02', ['01'])], { semente: [{ n: '01', notes: 'notas do 01' }], conciliacao: (lista) => ({ conciliados: lista }) });
    assert.strictEqual(ns(ret.entregues), '01,02');
    assert.ok(!rotulos.includes('ticket 01'), 'o ticket semeado nao roda de novo');
    assert.ok(prompts['02'].includes('Ticket 01 — notas do 01') && !prompts['02'].includes('undefined'), 'as notas do semeado chegam ao seguinte, sem arquivos');
    console.log('ok 8: a retomada semeada comeca do que falta');
  }

  {
    const { chamadas, prompts } = await rodar([T('01'), T('02'), T('03', ['01'])], { conciliacao: (lista) => ({ conciliados: lista }) });
    const constantes = [...bloco.matchAll(/const ([A-Z][A-Z_]+) =/g)].map((m) => m[1]);
    // a regra do marco recusado, que a sessao inline le na referencia de harness, e a mesma do prompt
    const recusado = 'corrija o campo que a recusa aponta e chame de novo';
    const harness = fs.readFileSync(path.join(__dirname, '..', 'references', 'harness', 'claude-code.md'), 'utf8').replace(/\s+/g, ' ');
    assert.ok(harness.includes(`recusado, ${recusado}`), 'a referencia do Claude Code diz a regra do marco recusado com as palavras do prompt');
    for (const prompt of [...Object.values(prompts), ...chamadas.map((c) => c.prompt)]) {
      assert.ok(!prompt.includes('&&'), 'nenhum prompt entrega comandos ligados por &&: a worktree isolada recusa o comando composto');
      assert.ok(prompt.includes('Ferramenta ausente: siga sem ela') && prompt.includes(`recusada: ${recusado}`), 'o marco ausente se dispensa, e o recusado se corrige');
      for (const nome of constantes) assert.ok(!new RegExp(`\\b${nome}\\b`).test(prompt), `o prompt nao cita o nome da constante ${nome}`);
    }
    console.log('ok 9: os prompts trazem os comandos em lista, e o marco recusado se corrige');
  }
  console.log('esqueleto: 9 checagens ok');
})().catch((e) => {
  console.error(`FALHA: ${e.message}`);
  process.exit(1);
});
