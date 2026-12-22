export type Tipo = 'PF' | 'PJ'

const PESOS_CNPJ = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
const PESOS_CPF = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]

/** Só letras e números, em maiúsculas. Vale para CPF e para o CNPJ alfanumérico. */
export const limparDocumento = (t: string) => t.toUpperCase().replace(/[^0-9A-Z]/g, '')

/** Módulo 11 com o valor de cada caractere igual ao código ASCII menos 48: 0 a 9 valem 0 a 9, A vale 17, Z vale 42. */
function digito(base: string, pesos: number[]) {
  const p = pesos.slice(pesos.length - base.length)
  let soma = 0
  for (let i = 0; i < base.length; i++) soma += (base.charCodeAt(i) - 48) * p[i]!
  const resto = soma % 11
  return resto < 2 ? 0 : 11 - resto
}

function verificadores(base: string, pesos: number[]) {
  const d1 = digito(base, pesos)
  return `${d1}${digito(base + d1, pesos)}`
}
export const verificadoresCpf = (base: string) => verificadores(base, PESOS_CPF)
export const verificadoresCnpj = (base: string) => verificadores(limparDocumento(base), PESOS_CNPJ)

export type Analise = { ok: true; tipo: Tipo; valor: string } | { ok: false; motivo: string }

export function analisarDocumento(texto: string): Analise {
  const v = limparDocumento(texto)
  if (/^\d{11}$/.test(v)) {
    if (/^(\d)\1+$/.test(v)) return { ok: false, motivo: 'CPF com todos os dígitos iguais' }
    return verificadoresCpf(v.slice(0, 9)) === v.slice(9) ? { ok: true, tipo: 'PF', valor: v } : { ok: false, motivo: 'CPF com dígito verificador errado' }
  }
  if (v.length === 14) {
    if (!/^\d{2}$/.test(v.slice(12))) return { ok: false, motivo: 'Os dois últimos caracteres do CNPJ são sempre números' }
    if (/^(\d)\1+$/.test(v)) return { ok: false, motivo: 'CNPJ com todos os dígitos iguais' }
    return verificadoresCnpj(v.slice(0, 12)) === v.slice(12) ? { ok: true, tipo: 'PJ', valor: v } : { ok: false, motivo: 'CNPJ com dígito verificador errado' }
  }
  if (v.length === 11) return { ok: false, motivo: 'CPF só tem números' }
  return { ok: false, motivo: `Documento com ${v.length} caracteres: CPF tem 11 e CNPJ tem 14` }
}

/** Texto já mascarado passa direto: o CPF com máscara tem 14 caracteres, como um CNPJ. */
export function formatarDocumento(v: string) {
  if (!/^[0-9A-Z]+$/.test(v)) return v
  if (v.length === 11) return `${v.slice(0, 3)}.${v.slice(3, 6)}.${v.slice(6, 9)}-${v.slice(9)}`
  if (v.length === 14) return `${v.slice(0, 2)}.${v.slice(2, 5)}.${v.slice(5, 8)}/${v.slice(8, 12)}-${v.slice(12)}`
  return v
}

/** CPF perde as pontas. CNPJ identifica empresa e é público, então aparece inteiro. */
export const mascararDocumento = (v: string) => (v.length === 11 ? `***.${v.slice(3, 6)}.${v.slice(6, 9)}-**` : formatarDocumento(v))

/** Matriz e filiais têm os 8 primeiros caracteres iguais. */
export const mesmaRaiz = (a: string, b: string) => a.length === 14 && b.length === 14 && a.slice(0, 8) === b.slice(0, 8)
