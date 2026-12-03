// Regrava no golden do e2e (hooks/painel.e2e.golden.ts) so os quadros que mudaram: roda o
// `claude plugin test .`, le as linhas @@GOLDEN@@ que o e2e imprime quando difere e mostra as linhas
// que mudaram em cada quadro; com --gravar, grava e confere o golden de novo.
// uso: node scripts/regrava-golden.mjs [--gravar]
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const golden = join(raiz, 'hooks', 'painel.e2e.golden.ts')
const teste = spawnSync('claude plugin test .', { cwd: raiz, encoding: 'utf8', shell: true, maxBuffer: 64 * 1024 * 1024 })
const recebidos = Object.fromEntries(
  `${teste.stdout ?? ''}${teste.stderr ?? ''}`.split(/\r?\n/).filter(l => l.startsWith('@@GOLDEN@@')).map(l => {
    const { nome, texto } = JSON.parse(l.slice('@@GOLDEN@@'.length))
    return [nome, texto]
  }),
)
const nomes = Object.keys(recebidos)
if (nomes.length === 0) {
  console.log(teste.status === 0 ? 'golden em dia' : `o teste falhou sem quadro do e2e:\n${teste.stdout}${teste.stderr}`)
  process.exit(teste.status === 0 ? 0 : 1)
}
const { GOLDEN } = await import(pathToFileURL(golden).href)
const novos = nomes.filter(n => !(n in GOLDEN))
const sobram = Object.keys(GOLDEN).filter(n => !(n in recebidos))
if (novos.length || sobram.length) throw new Error(`quadros novos ou sobrando, que se acertam a mao no golden: ${JSON.stringify({ novos, sobram })}`)
const diferentes = nomes.filter(n => recebidos[n] !== GOLDEN[n])
const esc = t => t.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')
let fonte = readFileSync(golden, 'utf8')
// o checkout no Windows tem CRLF, que o template literal le como LF: a troca guarda o fim de linha do arquivo
const eol = fonte.includes('\r\n') ? '\r\n' : '\n'
for (const nome of diferentes) {
  const de = `  ${JSON.stringify(nome)}: \`${esc(GOLDEN[nome])}\`,`.replace(/\n/g, eol)
  const para = `  ${JSON.stringify(nome)}: \`${esc(recebidos[nome])}\`,`.replace(/\n/g, eol)
  const vezes = fonte.split(de).length - 1
  if (vezes !== 1) throw new Error(`o quadro ${nome} aparece ${vezes} vezes no golden`)
  fonte = fonte.replace(de, () => para)
  const a = GOLDEN[nome].split('\n'), b = recebidos[nome].split('\n')
  console.log(`== ${nome} (${a.length} -> ${b.length} linhas)`)
  for (const l of a.filter(x => !b.includes(x))) console.log(`  - ${l}`)
  for (const l of b.filter(x => !a.includes(x))) console.log(`  + ${l}`)
}
console.log(`${diferentes.length} quadros diferentes de ${nomes.length}`)
if (process.argv.includes('--gravar')) {
  writeFileSync(golden, fonte)
  const depois = (await import(`${pathToFileURL(golden).href}?depois`)).GOLDEN
  const ainda = nomes.filter(n => recebidos[n] !== depois[n])
  if (ainda.length) throw new Error(`depois de gravar, ainda diferem: ${ainda.join(', ')}`)
  console.log('golden regravado e conferido')
}
