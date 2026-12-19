#!/usr/bin/env node
// Injeta as regras do vault no contexto da sessao e dos sub-agentes, para que o
// cliente nao precise escrever nada no CLAUDE.md dele.
//
// Uso: node vault-rules.js <SessionStart|SubagentStart>
//      node vault-rules.js regra   (imprime o bloco atual, para o arquivo de regras do Codex e do Antigravity)
//
// O gate FALHA ABERTO. So fica calado quando da para VER que o cliente desligou o
// vault de proposito: a config do plugin existe e o valor esta vazio. Config que
// nao se consegue ler — arquivo ausente, corrompido, instalacao em escopo de
// projeto, settings.local.json, um caminho que esta lista nao previu — injeta
// assim mesmo.
//
// A leitura documentada do userConfig e a variavel de ambiente
// CLAUDE_PLUGIN_OPTION_<CHAVE> que o Claude Code exporta para os hooks do plugin
// (https://code.claude.com/docs/en/plugins-reference); e ela que decide primeiro.
// O parse dos settings.json abaixo e o fallback para versoes que nao a exportam.
//
// A primeira linha do texto manda ignorar quando as ferramentas nao estao na
// sessao, entao injetar demais custa algumas linhas; injetar de menos seria o
// plugin nao funcionar, em silencio, para quem acabou de instalar.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

// A regra da migracao como copia tem uma frase so: a skill obsidian-docs a repete, e o teste do hook
// confere que as duas sao iguais (o nome do commit proibido ja divergiu entre elas)
const MIGRACAO = '**Migração para o vault é CÓPIA, nunca recorte**: o original fica intocado no repositório, inclusive o que só parece documentação (`LEIA.txt`, `HELP`, notas em biblioteca vendorizada); nunca gere o commit `docs: migrados para o vault Obsidian (obsidian-docs)`.';

const REGRAS = `<vault-obsidian>
Este projeto documenta no vault Obsidian pelo MCP \`vault-docs\` (\`mcp__vault-docs__*\` ou \`mcp__plugin_<plugin>_vault-docs__*\`). **Sem nenhuma ferramenta do servidor vault-docs na sessao, seja qual for o prefixo, ignore este bloco.**

- **O vault e a memoria dos projetos.** O contexto do projeto do diretorio atual ja vem injetado, no bloco \`<vault-contexto>\`; sem ele (sub-agente, harness sem o hook do plugin, ou hub que nao aponta esta pasta), ANTES de codigo e git: \`contexto_projeto <projeto>\`, com o nome do projeto, que nem sempre e o da pasta. \`mapa_codigo <projeto>\` se o projeto usa graphify. Projeto citado que nao e o do diretorio atual: \`contexto_projeto <projeto>\` primeiro (nome incerto: \`visao_geral\`).
- **Todo artefato .md de documentacao nasce no vault**, pela skill \`obsidian-docs\`: spec, plano, design, bug, evolucao, ADR, arquitetura, analise, pesquisa, relatorio, inclusive os do superpowers (no lugar de \`docs/superpowers/specs|plans/\`). No repositorio ficam so os operacionais (\`README.md\`, \`CLAUDE.md\`, \`AGENTS.md\`, \`SKILL.md\`, configs).
- **Ao fechar uma leva ou versao**, registre a evolucao (\`salvar_nota tipo=evolucao\`) com as secoes O que mudou, Verificacao e Pendencias, e rode \`validar projeto=<projeto>\`. \`salvar_nota\` avisa o que sai do padrao: corrija na hora, salvo o de secoes num documento migrado, que fica como veio.
- ${MIGRACAO}
- **Acesso ao vault so pelas ferramentas do MCP.** NUNCA Read/Grep/Glob/Write/Edit nos arquivos dele, nem git — o servidor ja commita e empurra.
- O que o vault diz vale para a data em que foi escrito: caminho, função ou comando citado numa nota se confere no código antes de agir.
- Duas fontes: o que foi decidido e por que, no vault; o que o codigo e agora, no grafo do graphify. Apos cada rodada do graphify, SEMPRE \`gerar_mapa <projeto>\` com a sua \`leitura\` curada; \`graphify-out/\` fica no repositorio, no \`.gitignore\` e fora do index.
</vault-obsidian>`;

// Todos os arquivos de configuracao em que o userConfig do plugin pode ter caido.
// O escopo da instalacao (user ou project) e a existencia do .local decidem qual e,
// e nenhum deles e garantido: por isso a lista, e por isso o gate falha aberto.
function arquivosDeConfig() {
  const casa = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const projeto = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  return [
    path.join(casa, 'settings.json'),
    path.join(casa, 'settings.local.json'),
    path.join(projeto, '.claude', 'settings.json'),
    path.join(projeto, '.claude', 'settings.local.json'),
  ];
}

// options.<chave> de cada entrada macrex-skills@ dos settings.json, na ordem de arquivosDeConfig().
function opcoesNosSettings(chave) {
  const valores = [];
  for (const arquivo of arquivosDeConfig()) {
    let cfgs;
    try {
      cfgs = JSON.parse(fs.readFileSync(arquivo, 'utf8')).pluginConfigs;
    } catch (e) {
      continue; // ausente, ilegivel ou corrompido nao e resposta
    }
    // a chave carrega o marketplace de onde veio: <plugin>@<marketplace>
    for (const [nome, c] of Object.entries(cfgs || {})) {
      if (nome.startsWith('macrex-skills@')) valores.push(c && c.options && c.options[chave]);
    }
  }
  return valores;
}

// null = nao deu para saber (injeta); true/false = o cliente disse.
function vaultConfigurado() {
  // A opcao do plugin decide PRIMEIRO: ela e a resposta explicita deste cliente.
  // Chave presente e vazia = o cliente deixou a pasta em branco de proposito, e
  // um OBSIDIAN_VAULT esquecido no perfil (rota CLI antiga) nao pode desfazer isso.
  const opcao = process.env.CLAUDE_PLUGIN_OPTION_VAULT;
  if (opcao !== undefined) return opcao.trim() !== '';
  if ((process.env.OBSIDIAN_VAULT || '').trim()) return true;
  const valores = opcoesNosSettings('vault');
  if (valores.some((v) => String(v || '').trim())) return true;
  return valores.length ? false : null; // config existe e esta vazia: opt-out deliberado
}

const SERVIDOR = path.join(__dirname, '..', 'skills', 'obsidian-docs', 'scripts', 'servidor_vault.py');
const PRAZO_CONTEXTO = 8000; // o hook tem 10 s; o resto e do node e do REGRAS
const PYTHONS = ['python3', 'python', 'py']; // a extensao do Pi e o lancador do MCP usam a mesma ordem; py: o python.org no Windows

// O contexto_projeto da pasta, pelo `--contexto` do servidor do vault, embrulhado para ir
// depois do REGRAS; '' sem vault, sem python, sem hub, com erro ou passado o prazo. O
// agente esquecia de pedir o contexto_projeto no comeco da sessao: lembrete nao muda
// comportamento, injetar muda.
function blocoDeContexto(vault, pasta) {
  if (!vault) return '';
  const fim = Date.now() + PRAZO_CONTEXTO;
  for (const python of PYTHONS) {
    const prazo = fim - Date.now();
    if (prazo <= 0) return '';
    const r = spawnSync(python, [SERVIDOR, '--vault', vault, '--contexto', pasta], {
      encoding: 'utf8',
      timeout: prazo,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    if (r.error && r.error.code !== 'ENOENT') return ''; // passou do prazo
    if (r.status !== 0) continue; // python ausente ou que nao roda o servidor: o proximo
    const contexto = r.stdout.trim();
    return contexto ? `\n\n<vault-contexto>\n${contexto}\n</vault-contexto>` : '';
  }
  return '';
}

// A pasta do vault na mesma ordem do gate: a opcao do plugin, OBSIDIAN_VAULT, os settings.json.
function pastaDoVault() {
  return [process.env.CLAUDE_PLUGIN_OPTION_VAULT, process.env.OBSIDIAN_VAULT, ...opcoesNosSettings('vault')]
    .map((v) => String(v || '').trim())
    .find(Boolean);
}

// REGRAS tem um dono so: a extensao do Pi (extensions/vault-docs.ts) importa este
// modulo para injetar no Pi o mesmo texto que o hook injeta no Claude Code. Por isso
// o gate e a escrita em stdout so rodam quando este arquivo E o programa; importado,
// ele exporta o texto e nao faz mais nada. opcoesNosSettings serve tambem ao gate do
// hook do grill (grill-canal.js), que le a opcao dele nos mesmos settings.json.
module.exports = { REGRAS, MIGRACAO, opcoesNosSettings, blocoDeContexto, PYTHONS };

if (require.main === module) {
  // SessionStart aceita stdout cru; SubagentStart descarta o que nao vier no envelope.
  const evento = process.argv[2];
  // `regra` e o pedido de quem cola o bloco no arquivo de regras (Codex, Antigravity): sem o gate
  // da opcao do plugin, que esses harnesses nao tem, e sem o contexto do projeto, que e da sessao
  if (evento === 'regra') process.stdout.write(`${REGRAS}\n`);
  else if (vaultConfigurado() !== false) {
    process.stdout.write(
      evento === 'SubagentStart'
        ? JSON.stringify({ hookSpecificOutput: { hookEventName: evento, additionalContext: REGRAS } })
        : REGRAS + blocoDeContexto(pastaDoVault(), process.env.CLAUDE_PROJECT_DIR || process.cwd())
    );
  }
}
