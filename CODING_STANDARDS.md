# Padrões de revisão

Só o que pede julgamento: o que dá para checar sozinho mora no `scripts/validar_repo.py`, nos testes e na CI. O revisor lê o diff contra estas regras.

## Texto de skill e de prompt

- Cada regra de comportamento está escrita uma vez, num lugar só, e o resto aponta para ela. Um corte de texto mantém toda regra que não foi decidida como removida: confira regra por regra contra o `HEAD`.
- O texto que instrui o agente (o prompt do esqueleto, o resultado de um marco, a mensagem de uma recusa) diz o que o código faz. Quando os dois dizem a mesma regra, ela vem de uma constante só.
- Regra nova da leva vale nos três modos (inline, sub-agents e workflow) e nos quatro harnesses, ou o texto diz onde ela não vale e por quê.

## Formatos gravados

- Mudança no formato do `time.md`, do `dados.json` ou do estado da leva lê o formato anterior sem perder dado, e a nota de evolução diz o que o plugin anterior faz com o formato novo.
