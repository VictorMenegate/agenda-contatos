import { semAcento } from './contato.ts'

export function jaro(a: string, b: string) {
  if (a === b) return 1
  if (!a || !b) return 0
  const alcance = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1)
  const usadoB = new Array<boolean>(b.length).fill(false)
  const deA: string[] = []
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - alcance); j < Math.min(b.length, i + alcance + 1); j++) {
      if (usadoB[j] || a[i] !== b[j]) continue
      usadoB[j] = true
      deA.push(a[i]!)
      break
    }
  }
  if (!deA.length) return 0
  const deB = [...b].filter((_, j) => usadoB[j])
  const trocas = deA.filter((c, i) => c !== deB[i]).length / 2
  const m = deA.length
  return (m / a.length + m / b.length + (m - trocas) / m) / 3
}
/** Winkler: prefixo igual (até 4 letras) aproxima. */
export function jaroWinkler(a: string, b: string) {
  const j = jaro(a, b)
  let p = 0
  while (p < 4 && p < a.length && a[p] === b[p]) p++
  return j + p * 0.1 * (1 - j)
}

const VAZIAS = new Set('de da do das dos e ltda me mei epp eireli sa ss cia companhia'.split(' '))
export function palavras(nome: string) {
  const t = semAcento(nome).replace(/\bs[./]\s?a\b\.?/g, ' ').replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean)
  const uteis = t.filter((p) => !VAZIAS.has(p))
  return uteis.length ? uteis : t
}

const parecidas = (a: string, b: string) => {
  if (a.length === 1 || b.length === 1) return a[0] === b[0] ? (a === b ? 1 : 0.9) : 0
  const s = jaroWinkler(a, b)
  return s >= 0.85 ? s : 0
}

/** De 0 a 1. Casa palavra com palavra, em qualquer ordem, e tolera nome do meio omitido ou abreviado. */
export function semelhancaDeNome(x: string, y: string) {
  const a = palavras(x)
  const b = palavras(y)
  if (!a.length || !b.length) return 0
  if (a.join('') === b.join('')) return 1
  const pares = a.flatMap((p, i) => b.map((q, j) => ({ i, j, s: parecidas(p, q) }))).filter((p) => p.s > 0).sort((p, q) => q.s - p.s)
  const casadoA = new Set<number>()
  const casadoB = new Set<number>()
  // Inicial casada pesa como a palavra inteira que ela representa.
  const pesoA = a.map((p) => p.length)
  const pesoB = b.map((p) => p.length)
  let comum = 0
  for (const { i, j, s } of pares) {
    if (casadoA.has(i) || casadoB.has(j)) continue
    casadoA.add(i); casadoB.add(j)
    const peso = Math.max(pesoA[i]!, pesoB[j]!)
    pesoA[i] = pesoB[j] = peso
    comum += s * peso
  }
  const total = (l: number[]) => l.reduce((s, n) => s + n, 0)
  const dice = (2 * comum) / (total(pesoA) + total(pesoB))
  if (Math.min(a.length, b.length) < 2) return dice
  return (dice + comum / Math.min(total(pesoA), total(pesoB))) / 2
}

/** Som aproximado em português: Souza e Sousa, Thiago e Tiago, Kátia e Cátia dão a mesma chave. */
export const som = (p: string) =>
  p.replace(/ph/g, 'f').replace(/[sc]h/g, 'x').replace(/th/g, 't').replace(/h/g, '').replace(/qu|k/g, 'c').replace(/c(?=[eiy])/g, 's').replace(/z/g, 's').replace(/y/g, 'i').replace(/w/g, 'v').replace(/(.)\1+/g, '$1').slice(0, 6)
