---
name: faz
description: Uma leva inteira, do interrogatório à validação — /faz <pedido> a abre e a linha que nomeia /faz leva <documento> a cumpre. Só por invocação do usuário.
argument-hint: <o que fazer>
disable-model-invocation: true
---

# /faz — do pedido à leva verificada

# Versao: 3.43

Esta skill **simplifica um fluxo que já existe**, o SDD/TDD do Matt Pocock: as skills dele fazem
o trabalho, esta só encadeia, e o usuário decide tudo no interrogatório: depois dele, uma linha
colada roda a leva inteira, por horas se for preciso, sem parar para perguntar.

## O harness, antes de tudo

Leia só a referência do seu harness — a mecânica de invocar skill, perguntar, abrir sub-agente e
segurar a sessão é a de lá:

- ferramentas `Skill`, `AskUserQuestion` e `Agent`, e a skill chegou com "Base directory for this
  skill" → `references/harness/claude-code.md`;
- ferramentas `read`, `bash`, `edit` e `write`, e a skill chegou como
  `<skill name="..." location="...">` → `references/harness/pi.md`;
- `apply_patch` e `exec`, skills por `$nome` → `references/harness/codex.md`;
- system prompt do Antigravity, skills por `/nome` → `references/harness/antigravity.md`.

`references/` e `scripts/` saem da pasta deste SKILL.md — a que o harness anunciou ao carregá-lo, a
do caminho que a linha citou ou, com o texto sem caminho, `~/.codex/skills/` no Codex (no clone,
`macrex/skills/faz`) e `~/.gemini/config/skills/faz` no Antigravity.

## Onde as notas vivem

O documento do entendimento, a spec (que cresce nele, in-place), os tickets e a nota do fechamento
vivem no mesmo tracker: o do documento que a linha cita ou, no grill, que ainda vai gravá-lo:

- MCP `vault-docs` na sessão → vault Obsidian, pela `/obsidian-docs`;
- sem ele → o tracker que `/setup-matt-pocock-skills` configurou ou, sem nenhum, os arquivos locais
  que `to-spec` e `to-tickets` já escrevem por padrão (`.scratch/<feature>/`).

Esta seção é a configuração de tracker que as skills do Matt esperam ter recebido:
`docs/agents/issue-tracker.md` ausente não pede o `/setup-matt-pocock-skills`.

## Qual dos dois você está cumprindo

- `leva` seguido de um documento (título de nota ou caminho) → `references/leva.md`: a linha que o
  interrogatório imprimiu;
- qualquer outro pedido → `references/interrogatorio.md`: o grill.

Leia só o arquivo do seu e cumpra-o.
