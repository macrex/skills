// Grava a visao de cada estado de exemplo (hooks/visao.exemplos.ts) na pasta dada: um
// <nome>.json por exemplo e o indice.js, um modulo ES que exporta todos juntos, para o mod do herdr-app
// importar sem leitura assincrona. Rode com o Node 24, que tira os tipos do .ts:
//   node scripts/exemplos-da-visao.ts <painel-faz-herdr>/mods/painel-macrex/exemplos

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { EXEMPLOS } from '../hooks/visao.exemplos.ts'
import { visao } from '../hooks/painel/dominio/visao.ts'

const destino = process.argv[2]
if (!destino) {
  console.error('uso: node scripts/exemplos-da-visao.ts <pasta de destino>')
  process.exit(2)
}
mkdirSync(destino, { recursive: true })
const visoes = Object.fromEntries(Object.entries(EXEMPLOS).map(([nome, entrada]) => [nome, visao(entrada)]))
for (const [nome, v] of Object.entries(visoes)) writeFileSync(join(destino, `${nome}.json`), `${JSON.stringify(v, null, 2)}\n`)
writeFileSync(join(destino, 'indice.js'), `// gerado por scripts/exemplos-da-visao.ts do skills-publico; nao edite\nexport default ${JSON.stringify(visoes, null, 2)}\n`)
console.log(`${Object.keys(visoes).length} exemplos em ${destino}: ${Object.keys(visoes).join(', ')}`)
