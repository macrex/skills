#!/usr/bin/env node
'use strict';
// Os tokens da leva medidos no transcript que o Claude Code grava em disco: o painel da leva
// (hooks/painel/features/nucleo.ts) o chama no marco que fecha um ticket ou um item e no
// fechamento, porque o arquivo passa do teto do $.fs.read do mod.
//
// Entrada no stdin, JSON: { sessoes: string[], consultas: { chave, agentes?, fora?, janelas? }[] }.
// Saida no stdout, JSON: { [chave]: number }, o total (entrada, saida e cache lido e escrito) das
// respostas do modelo; a chave sem nenhum arquivo lido fica de fora.
//   agentes  soma so os arquivos desses sub-agentes;
//   fora     sem agentes, soma o da sessao e os dos sub-agentes que nao estao nela;
//   janelas  so as respostas cujo timestamp (ms) cai em alguma [inicio, fim], cada uma uma vez.
// A sessao e <config>/projects/*/<id>.jsonl, com <config> o CLAUDE_CONFIG_DIR ou ~/.claude, e cada
// sub-agente e <id>/subagents/agent-<agentId>.jsonl ao lado dela, e cada agente de workflow,
// <id>/subagents/workflows/<runId>/agent-<agentId>.jsonl (o journal.jsonl do run nao e de agente).
// shortcut: o formato do .jsonl e interno do Claude Code, nao um contrato documentado; quebrar = sem tokens, nunca numero errado; trocar por uma API de uso por agente, se o Claude Code der uma
//
// Uso: echo '{"sessoes":[...],"consultas":[...]}' | node tokens-do-transcript.js

const fs = require('fs');
const os = require('os');
const path = require('path');

const USO = ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens'];

// As respostas do modelo de um arquivo, uma por message.id e requestId (cada bloco repete a linha
// com o mesmo uso); a linha que nao fecha (o arquivo sendo escrito) fica de fora.
function respostas(texto) {
  const vistas = new Map();
  for (const linha of texto.split('\n')) {
    if (!linha.includes('"usage"')) continue;
    let l;
    try {
      l = JSON.parse(linha);
    } catch (e) {
      continue;
    }
    const uso = l && l.type === 'assistant' && l.message && l.message.usage;
    if (!uso) continue;
    const id = `${l.message.id}|${l.requestId}`;
    if (!vistas.has(id)) vistas.set(id, { id, em: Date.parse(l.timestamp), tokens: USO.reduce((n, k) => n + (Number(uso[k]) || 0), 0) });
  }
  return [...vistas.values()];
}

// A soma pura de uma consulta sobre os arquivos lidos ({ agente: null para a sessao, respostas }),
// ou undefined sem nenhum arquivo dela.
function somar(arquivos, consulta) {
  const dela = arquivos.filter((a) =>
    consulta.agentes ? a.agente != null && consulta.agentes.includes(a.agente) : a.agente == null || !(consulta.fora || []).includes(a.agente)
  );
  if (dela.length === 0) return undefined;
  const contadas = new Set();
  let total = 0;
  for (const r of dela.flatMap((a) => a.respostas)) {
    if (contadas.has(r.id)) continue;
    if (consulta.janelas && !consulta.janelas.some(([a, b]) => r.em >= a && r.em <= b)) continue;
    contadas.add(r.id);
    total += r.tokens;
  }
  return total;
}

// Os arquivos das sessoes, cada um lido uma vez: a sessao em qualquer pasta de projeto e os sub-agentes ao lado dela.
function arquivosDas(sessoes, config) {
  const projetos = path.join(config, 'projects');
  let pastas = [];
  try {
    pastas = fs.readdirSync(projetos).map((p) => path.join(projetos, p));
  } catch (e) {
    return [];
  }
  const ler = (arquivo) => {
    try {
      return respostas(fs.readFileSync(arquivo, 'utf8'));
    } catch (e) {
      return undefined;
    }
  };
  const arquivos = [];
  for (const id of sessoes) {
    for (const pasta of pastas) {
      const daSessao = ler(path.join(pasta, `${id}.jsonl`));
      if (daSessao) arquivos.push({ agente: null, respostas: daSessao });
      // os sub-agentes em subagents/ e os de cada workflow em subagents/workflows/<runId>/
      const sub = path.join(pasta, id, 'subagents');
      const nomes = (dir) => {
        try {
          return fs.readdirSync(dir);
        } catch (e) {
          return [];
        }
      };
      const dirs = [sub, ...nomes(path.join(sub, 'workflows')).map((run) => path.join(sub, 'workflows', run))];
      for (const dir of dirs) {
        for (const nome of nomes(dir)) {
          const agente = /^agent-(.+)\.jsonl$/.exec(nome);
          const lidas = agente && ler(path.join(dir, nome));
          if (lidas) arquivos.push({ agente: agente[1], respostas: lidas });
        }
      }
    }
  }
  return arquivos;
}

function medir(entrada, config) {
  const arquivos = arquivosDas(entrada.sessoes || [], config);
  const medidos = {};
  for (const c of entrada.consultas || []) {
    const n = somar(arquivos, c);
    if (n !== undefined) medidos[c.chave] = n;
  }
  return medidos;
}

module.exports = { respostas, somar, medir };

if (require.main === module) {
  let entrada = '';
  process.stdin.on('data', (d) => (entrada += d));
  process.stdin.on('end', () => {
    const config = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
    process.stdout.write(JSON.stringify(medir(JSON.parse(entrada), config)));
  });
}
