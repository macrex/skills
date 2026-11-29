#!/usr/bin/env node
'use strict';
// Checagem do esqueleto do workflow da leva (references/workflow-tickets.md), com dubles de agent,
// parallel, phase e log no lugar do harness:
//   1. o bloco js compila como corpo de funcao assincrona, como a ferramenta Workflow o roda;
//   2. tudo verde: uma conciliacao por onda, que pousa sem a rapida o branch que ja traz a ponta,
//      resolve o conflito que sobra e guarda os parados; a excecao do pouso so na onda de um ticket;
//   3. o ticket que a conciliacao recusa para, com os que dependem dele;
//   4. o ticket vermelho no portao chega a conciliacao como parado, com a worktree dele; o dependente
//      para, e o independente segue na onda seguinte;
//   5. o vermelho de antes da onda para o workflow sem entregues.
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
const corpo = (tickets) => bloco
  .replace('export const meta', 'const meta')
  .replace(/const TICKETS = \[[\s\S]*?\n\]/, `const TICKETS = ${JSON.stringify(tickets)}`);

const T = (n, bloqueadoPor = []) => ({ n, ticket: `T${n}`, dica: '', bloqueadoPor });
const verde = (n) => ({ ticket: `T${n}`, done: true, testsPass: true, checksPass: true, tests: '3/3', files: [`f${n}`], notes: `notas ${n}`, blockers: '', worktree: `/wt/${n}` });
const ns = (xs) => xs.map((x) => x.n).join();

// roda o esqueleto com os tickets do cenario: o agente de cada ticket devolve verde, menos os
// vermelhos; a conciliacao devolve o que o cenario decide sobre a lista que recebeu
async function rodar(tickets, { conciliacao, vermelhos = [] }) {
  const chamadas = [];
  let k = 0;
  const agent = async (prompt, opts) => {
    const [tipo, n] = opts.label.split(' ');
    if (tipo === 'ticket' || tipo === 'reparo') return vermelhos.includes(n) ? { ...verde(n), testsPass: false, blockers: `falha em ${n}` } : verde(n);
    assert.strictEqual(tipo, 'conciliacao', `label inesperado: ${opts.label}`);
    const lista = [...prompt.matchAll(/^- ticket (\S+):/gm)].map((m) => m[1]);
    chamadas.push({ prompt, lista, parados: (/^Parados da onda: (.*)$/m.exec(prompt) || [])[1] });
    return { conciliados: [], recusados: [], testsPass: true, checksPass: true, tests: 'ok', ponta: `p${++k}`, notes: '', ...conciliacao(lista) };
  };
  const parallel = async (fns) => Promise.all(fns.map((f) => f()));
  const ret = await new AsyncFunction('agent', 'parallel', 'phase', 'log', corpo(tickets))(agent, parallel, () => {}, () => {});
  return { ret, chamadas };
}

(async () => {
  new AsyncFunction('agent', 'parallel', 'phase', 'log', corpo([]));
  console.log('ok 1: o bloco compila');

  {
    const { ret, chamadas } = await rodar([T('01'), T('02'), T('03', ['01'])], { conciliacao: (lista) => ({ conciliados: lista }) });
    assert.strictEqual(ns(ret.entregues), '01,02,03');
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
    const { ret, chamadas } = await rodar([T('01'), T('02'), T('03', ['02']), T('04', ['01'])], { vermelhos: ['02'], conciliacao: (lista) => ({ conciliados: lista }) });
    assert.strictEqual(ns(ret.entregues), '01,04');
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
  console.log('esqueleto: 5 checagens ok');
})().catch((e) => {
  console.error(`FALHA: ${e.message}`);
  process.exit(1);
});
