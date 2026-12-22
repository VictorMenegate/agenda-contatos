import { chaveEmail, chaveEndereco, PAPEIS, semAcento, type Ficha } from './contato.ts'

/** Campos de valor único. Tipo e documento andam juntos, e a inscrição leva a UF dela. */
export const GRUPOS = {
  nome: ['nome'], identidade: ['tipo', 'documento'], fantasia: ['fantasia'], inscricao: ['ie', 'ieUf'], observacao: ['observacao'],
} as const satisfies Record<string, readonly (keyof Ficha)[]>
export type Grupo = keyof typeof GRUPOS
export type Lado = 'a' | 'b'
export type Escolhas = Record<Grupo, Lado>

const LISTAS = {
  papeis: (x: unknown) => x as string, etiquetas: (x: unknown) => semAcento(x as string),
  emails: (x: unknown) => chaveEmail((x as { valor: string }).valor), telefones: (x: unknown) => (x as { valor: string }).valor,
  enderecos: (x: unknown) => chaveEndereco(x as Ficha['enderecos'][number]),
} as const
export type Lista = keyof typeof LISTAS
export const NOMES_LISTA = Object.keys(LISTAS) as Lista[]
export const chaveDoItem = (l: Lista, x: unknown) => LISTAS[l](x)

const valorDe = (f: Ficha, g: Grupo) => (g === 'identidade' ? f.documento : g === 'inscricao' ? f.ie : f[g])

/** Preenchido vence vazio; no nome e na observação, o mais longo costuma ser o mais completo; no resto, empate fica com A. */
export function sugerir(a: Ficha, b: Ficha): Escolhas {
  const lado = (g: Grupo): Lado => {
    const [x, y] = [valorDe(a, g), valorDe(b, g)]
    if (!x || !y) return !x && y ? 'b' : 'a'
    return (g === 'nome' || g === 'observacao') && y.length > x.length ? 'b' : 'a'
  }
  const e = Object.fromEntries((Object.keys(GRUPOS) as Grupo[]).map((g) => [g, lado(g)])) as Escolhas
  return e
}

/** Junta B em A. "fora" traz as chaves dos itens de lista que a pessoa descartou. */
export function mesclar(a: Ficha, b: Ficha, escolhas: Escolhas, fora: Partial<Record<Lista, string[]>> = {}): Ficha {
  const r: Ficha = structuredClone(a)
  for (const g of Object.keys(GRUPOS) as Grupo[]) {
    const de = escolhas[g] === 'a' ? a : b
    for (const c of GRUPOS[g]) (r as unknown as Record<string, unknown>)[c] = de[c]
  }
  if (r.tipo === 'PF') r.fantasia = ''
  for (const l of NOMES_LISTA) {
    const vistos = new Set(fora[l] ?? [])
    const itens = [...a[l], ...b[l]].filter((x) => { const k = chaveDoItem(l, x); if (vistos.has(k)) return false; vistos.add(k); return true })
    ;(r as unknown as Record<string, unknown>)[l] = structuredClone(itens)
  }
  // O mesmo telefone nas duas fichas: se só uma diz que é "trabalho", o rótulo não se perde.
  for (const l of ['emails', 'telefones', 'enderecos'] as const) {
    for (const x of r[l]) x.rotulo ||= b[l].find((y) => chaveDoItem(l, y) === chaveDoItem(l, x))?.rotulo ?? ''
  }
  r.papeis = PAPEIS.filter((p) => r.papeis.includes(p))
  // Obrigação de guarda não se perde na mesclagem: vale a mais longa.
  r.guardarAte = a.guardarAte > b.guardarAte ? a.guardarAte : b.guardarAte
  return r
}

/** Preenche o que falta em A com o que B tem, sem trocar nada do que A já tem. */
export function completar(a: Ficha, b: Ficha): Ficha {
  const e = Object.fromEntries((Object.keys(GRUPOS) as Grupo[]).map((g) => [g, valorDe(a, g) ? 'a' : 'b'])) as Escolhas
  return mesclar(a, b, e)
}

const igual = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y)

/**
 * Desfaz em três vias: o que ainda está como a mesclagem deixou volta ao que era antes;
 * o que alguém editou depois é preservado e listado em "mantidos".
 */
export function desfazer(antes: Ficha, depois: Ficha, atual: Ficha): { ficha: Ficha; mantidos: string[] } {
  const r: Ficha = structuredClone(atual)
  const solto = r as unknown as Record<string, unknown>
  const mantidos: string[] = []
  for (const [g, campos] of [...Object.entries(GRUPOS), ['guardarAte', ['guardarAte']]] as [string, readonly (keyof Ficha)[]][]) {
    if (campos.every((c) => igual(atual[c], depois[c]))) for (const c of campos) solto[c] = antes[c]
    else mantidos.push(g)
  }
  for (const l of NOMES_LISTA) {
    const mapa = (f: Ficha) => new Map((f[l] as unknown[]).map((x) => [chaveDoItem(l, x), x]))
    const [ma, md, mt] = [mapa(antes), mapa(depois), mapa(atual)]
    const itens: unknown[] = []
    let mexido = false
    for (const [k, x] of ma) {
      if (!mt.has(k)) { if (md.has(k)) mexido = true; else itens.push(x); continue }
      const editado = !igual(mt.get(k), md.get(k))
      mexido ||= editado
      itens.push(editado ? mt.get(k) : x)
    }
    for (const [k, x] of mt) if (!ma.has(k) && !igual(md.get(k), x)) { itens.push(x); mexido = true }
    if (mexido) mantidos.push(l)
    solto[l] = itens
  }
  return { ficha: r, mantidos }
}
