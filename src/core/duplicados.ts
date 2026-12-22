import { chaveEmail, chaveEndereco, formatarTelefone, type Ficha } from './contato.ts'
import { mesmaRaiz } from './documento.ts'
import { palavras, semelhancaDeNome, som } from './semelhanca.ts'

export type Registro = { id: number; ficha: Ficha }
export interface Sinal { sinal: 'documento' | 'nome' | 'e-mail' | 'telefone' | 'endereço' | 'tipo'; pontos: number; detalhe: string }
export type Nivel = 'alta' | 'média' | 'baixa'
export interface Avaliacao { pontos: number; nivel: Nivel | null; sinais: Sinal[] }
export interface Par extends Avaliacao { a: number; b: number }

export const CORTE = 45
const nivelDe = (p: number): Nivel | null => (p >= 80 ? 'alta' : p >= 60 ? 'média' : p >= CORTE ? 'baixa' : null)
const emComum = (a: string[], b: string[]) => a.find((x) => b.includes(x))

export function pontuar(a: Ficha, b: Ficha): Avaliacao {
  const sinais: Sinal[] = []
  let veto = false
  if (a.documento && b.documento) {
    if (a.documento === b.documento) sinais.push({ sinal: 'documento', pontos: 70, detalhe: 'Mesmo documento' })
    else if (a.tipo === b.tipo) {
      // Dois documentos válidos do mesmo tipo são duas pessoas ou dois estabelecimentos, por mais que o resto coincida.
      veto = true
      sinais.push({ sinal: 'documento', pontos: -100, detalhe: mesmaRaiz(a.documento, b.documento) ? 'Matriz e filial' : 'Documentos diferentes' })
    } else sinais.push({ sinal: 'tipo', pontos: -30, detalhe: 'Pessoa e empresa' })
  }
  const nomes = (f: Ficha) => [f.nome, f.fantasia].filter(Boolean)
  const s = Math.max(0, ...nomes(a).flatMap((x) => nomes(b).map((y) => semelhancaDeNome(x, y))))
  if (s >= 0.8) sinais.push({ sinal: 'nome', pontos: Math.round(20 + ((s - 0.8) / 0.2) * 25), detalhe: s === 1 ? 'Mesmo nome' : `Nome ${Math.floor(s * 100)}% parecido` })
  else if (s < 0.5) sinais.push({ sinal: 'nome', pontos: -25, detalhe: 'Nomes diferentes' })
  const email = emComum(a.emails.map((m) => chaveEmail(m.valor)), b.emails.map((m) => chaveEmail(m.valor)))
  if (email) sinais.push({ sinal: 'e-mail', pontos: 30, detalhe: email })
  const fone = emComum(a.telefones.map((m) => m.valor), b.telefones.map((m) => m.valor))
  if (fone) sinais.push({ sinal: 'telefone', pontos: 25, detalhe: formatarTelefone(fone) })
  if (emComum(a.enderecos.map(chaveEndereco), b.enderecos.map(chaveEndereco))) sinais.push({ sinal: 'endereço', pontos: 10, detalhe: 'Mesmo endereço' })
  const pontos = veto ? 0 : Math.max(0, Math.min(100, sinais.reduce((t, x) => t + x.pontos, 0)))
  return { pontos, nivel: nivelDe(pontos), sinais }
}

/** Só se comparam fichas que têm ao menos uma destas chaves em comum. */
export function chavesDeBloco(f: Ficha): string[] {
  const k = new Set<string>()
  if (f.documento) k.add(`d:${f.documento}`)
  for (const m of f.emails) k.add(`e:${chaveEmail(m.valor)}`)
  for (const m of f.telefones) k.add(`t:${m.valor}`)
  for (const nome of [f.nome, f.fantasia]) {
    const p = palavras(nome).map(som).filter(Boolean)
    if (!p.length) continue
    for (const x of p) if (x.length > 2) k.add(`n:${x}`)
    if (p.length > 1) k.add(`p:${[p[0], p.at(-1)].sort().join('+')}`)
    k.add(`j:${palavras(nome).join('')}`)
  }
  return [...k]
}

export interface Resultado { pares: Par[]; comparados: number; possiveis: number; blocosPulados: number }

/** Bloco grande demais ("Silva") custa n² e não separa ninguém: é pulado, e quem está nele ainda se encontra pelas outras chaves. */
export function detectar(registros: Registro[], tetoDoBloco = 60): Resultado {
  const blocos = new Map<string, number[]>()
  registros.forEach((r, i) => { for (const k of chavesDeBloco(r.ficha)) { const b = blocos.get(k); if (b) b.push(i); else blocos.set(k, [i]) } })
  const vistos = new Set<number>()
  const pares: Par[] = []
  let blocosPulados = 0
  const n = registros.length
  for (const [chave, b] of blocos) {
    if (b.length > tetoDoBloco && !chave.startsWith('d:')) { blocosPulados++; continue }
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
      const id = b[i]! * n + b[j]!
      if (vistos.has(id)) continue
      vistos.add(id)
      const [x, y] = [registros[b[i]!]!, registros[b[j]!]!]
      const v = pontuar(x.ficha, y.ficha)
      if (v.nivel) pares.push({ a: Math.min(x.id, y.id), b: Math.max(x.id, y.id), ...v })
    }
  }
  pares.sort((p, q) => q.pontos - p.pontos || p.a - q.a || p.b - q.b)
  return { pares, comparados: vistos.size, possiveis: n ? (n * (n - 1)) / 2 : 0, blocosPulados }
}
