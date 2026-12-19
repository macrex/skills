// Tudo o que a CI confere, num comando so, mais os tipos do mod (que so rodam aqui: a CI nao tem a
// pasta de tipos que o Claude Code gera). E a lista unica: a .github/workflows/ci.yml chama este script.
// uso: node scripts/verificar.mjs
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const CONFERENCIAS = [
  ['Manifestos, frontmatter, harnesses, camadas do painel e versoes', 'python scripts/validar_repo.py'],
  ['Hook do vault', 'node hooks/teste-vault-rules.js'],
  ['Hook do grill', 'node hooks/teste-grill-canal.js'],
  ['Tokens do transcript', 'node hooks/teste-tokens-do-transcript.js'],
  ['Extensao do Pi (grill)', 'node --experimental-strip-types extensions/teste-grill-canal.mjs'],
  ['Manifesto do mod', 'claude plugin validate .claude-plugin/plugin.json'],
  ['Painel da leva', 'claude plugin test .'],
  ['Servidor do vault (sintaxe)', 'python -m py_compile skills/obsidian-docs/scripts/servidor_vault.py skills/obsidian-docs/scripts/validar_vault.py'],
  ['Servidor do vault', 'python skills/obsidian-docs/scripts/teste_servidor_vault.py'],
  ['Lancador do vault-docs', 'node skills/obsidian-docs/scripts/teste-vault-docs.js'],
  ['Extensao do Pi (vault-docs)', 'node --experimental-strip-types extensions/teste-vault-docs.mjs'],
  ['Descobridor do /cpv', 'node skills/cpv/scripts/teste-repos-da-leva.js'],
  ['Varredor de segredos do /cpv', 'node skills/cpv/scripts/teste-segredos.js'],
  ['Localizador das skills do Matt', 'node skills/faz/scripts/teste-skills-do-matt.js'],
  ['Esqueleto do workflow da leva', 'node skills/faz/scripts/teste-esqueleto.js'],
  ['Servidor da grill-tela', 'node skills/grill-tela/scripts/teste-grill-tela.js'],
]

// os tipos do mod: o Claude Code gera a pasta ao carregar o mod e o git a ignora; a worktree a copia do
// checkout principal, e onde ela nao existe (a CI, o clone novo) o tsc fica de fora, com o aviso
const tipos = '.claude-plugin/types'
if (!existsSync(join(raiz, tipos))) {
  const comum = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: raiz, encoding: 'utf8' }).stdout.trim()
  const doPrincipal = join(dirname(comum), tipos)
  if (comum && existsSync(doPrincipal)) cpSync(doPrincipal, join(raiz, tipos), { recursive: true })
}
if (existsSync(join(raiz, tipos))) CONFERENCIAS.push(['Tipos do mod', 'npx -p typescript tsc -p scripts/tsconfig.portao.json'])
else console.log(`aviso: sem ${tipos} (abra o Claude Code neste checkout para gera-la); os tipos do mod ficam sem conferir`)

const falhas = []
for (const [nome, comando] of CONFERENCIAS) {
  console.log(`\n== ${nome}: ${comando}`)
  if (spawnSync(comando, { cwd: raiz, shell: true, stdio: 'inherit' }).status !== 0) falhas.push(`${nome}: ${comando}`)
}
console.log(falhas.length ? `\nFALHOU:\n${falhas.join('\n')}` : `\nok: ${CONFERENCIAS.length} conferencias`)
process.exit(falhas.length ? 1 : 0)
