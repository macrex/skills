# Ferramentas do vault ausentes — o que conferir em cada harness

O prefixo depende do harness: `mcp__vault-docs__*` (`npx skills add` no Claude Code, e Pi),
`mcp__plugin_macrex-skills_vault-docs__*` (plugin), e o prefixo próprio que Codex e Antigravity dão
ao servidor `vault-docs`.

- **Claude Code**: confira com `claude mcp list`. Skill vinda do plugin (está sob
  `~/.claude/plugins/cache/`): o plugin já declara o servidor; **não** rode `--instalar` (criaria um
  segundo `vault-docs`) — falta o reinício, ou o servidor não subiu (sem `python` no PATH, o
  `claude mcp list` o mostra falhando). A pasta do vault em branco não tira as ferramentas: o
  servidor sobe sem ela, e cada chamada responde `Vault nao configurado`; o cliente a preenche em
  `/config`. Vinda do `npx skills add`: registre com
  `python <pasta da skill obsidian-docs>/scripts/servidor_vault.py --instalar --vault <pasta de projetos do vault>`
  (`python3` fora do Windows).
  O reinício do Claude Code é do usuário (sessão aberta antes do registro não carrega o servidor).
- **Pi**: as ferramentas vêm da extensão `vault-docs` do pacote; não há MCP para registrar, e
  `claude mcp list` e `--instalar` não existem aqui. Faltam por `OBSIDIAN_VAULT` vazia, pacote
  fora do `pi list`, nenhum `python3` nem `python` que suba o servidor, ou servidor que não listou
  as ferramentas; em todos, salvo o pacote fora do `pi list`, a extensão avisa a causa na abertura
  da sessão. Diga qual.
- **Codex** e **Antigravity** (CLI `agy`; um `mcp_config.json` com BOM quebra o `agy mcp`):
  registre com
  `<codex|agy> mcp add vault-docs -- python <pasta da skill obsidian-docs>/scripts/servidor_vault.py --vault <pasta de projetos do vault>`
  (`python3` fora do Windows) e peça o reinício. As regras do vault, nos dois, são o bloco
  `<vault-obsidian>` colado no arquivo de regras, que não acompanha o hook: a cada atualização,
  troque-o pela saída de `node <raiz do clone das skills>/hooks/vault-rules.js regra`.
