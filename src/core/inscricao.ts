export const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'] as const

const soma = (v: string, pesos: number[]) => pesos.reduce((s, p, i) => s + Number(v[i]) * p, 0)
/** Regra mais comum entre os estados: 11 menos o resto, com 10 e 11 virando zero. */
const mod11 = (v: string, pesos: number[]) => { const d = 11 - (soma(v, pesos) % 11); return d > 9 ? 0 : d }

const REGRAS: Record<string, { tamanho: number; confere: (v: string) => boolean }> = {
  SP: {
    tamanho: 12,
    confere: (v) => (soma(v, [1, 3, 4, 5, 6, 7, 8, 10]) % 11) % 10 === Number(v[8]) && (soma(v, [3, 2, 10, 9, 8, 7, 6, 5, 4, 3, 2]) % 11) % 10 === Number(v[11]),
  },
  RJ: { tamanho: 8, confere: (v) => mod11(v, [2, 7, 6, 5, 4, 3, 2]) === Number(v[7]) },
  PR: { tamanho: 10, confere: (v) => mod11(v, [3, 2, 7, 6, 5, 4, 3, 2]) === Number(v[8]) && mod11(v, [4, 3, 2, 7, 6, 5, 4, 3, 2]) === Number(v[9]) },
  SC: { tamanho: 9, confere: (v) => mod11(v, [9, 8, 7, 6, 5, 4, 3, 2]) === Number(v[8]) },
  RS: { tamanho: 10, confere: (v) => mod11(v, [2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(v[9]) },
}
export const UFS_COM_DIGITO = Object.keys(REGRAS)

export type AnaliseIe = { ok: true; valor: string; conferida: boolean } | { ok: false; motivo: string }

/** "conferida" diz se o dígito foi calculado ou se só o formato foi visto. */
export function analisarInscricao(texto: string, uf: string): AnaliseIe {
  const t = texto.trim().toUpperCase()
  if (/^ISENT[OA]$/.test(t)) return { ok: true, valor: 'ISENTO', conferida: false }
  if (!(UFS as readonly string[]).includes(uf)) return { ok: false, motivo: 'Inscrição estadual precisa da UF' }
  const v = t.replace(/[.\-/\s]/g, '')
  if (!/^\d+$/.test(v)) return { ok: false, motivo: 'Inscrição estadual só tem números ou “ISENTO”' }
  const r = REGRAS[uf]
  if (!r) return v.length >= 8 && v.length <= 14 ? { ok: true, valor: v, conferida: false } : { ok: false, motivo: 'Inscrição estadual tem de 8 a 14 números' }
  if (v.length !== r.tamanho) return { ok: false, motivo: `Inscrição estadual de ${uf} tem ${r.tamanho} números` }
  return r.confere(v) ? { ok: true, valor: v, conferida: true } : { ok: false, motivo: `Inscrição estadual de ${uf} com dígito errado` }
}
