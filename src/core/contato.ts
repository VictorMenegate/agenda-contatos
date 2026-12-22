import { analisarDocumento, mascararDocumento, type Tipo } from './documento.ts'
import { analisarInscricao, UFS } from './inscricao.ts'

export const PAPEIS = ['cliente', 'fornecedor', 'transportador', 'parceiro'] as const
export type Papel = (typeof PAPEIS)[number]
export interface Meio { valor: string; rotulo: string }
export interface Endereco { rotulo: string; cep: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string }
/** O conteúdo de um contato, já normalizado. Campo vazio é '' e o primeiro de cada lista é o principal. */
export interface Ficha {
  tipo: Tipo; nome: string; fantasia: string; documento: string; ie: string; ieUf: string; observacao: string
  /** Data até a qual a lei obriga a guardar os dados (nota fiscal, por exemplo). */
  guardarAte: string
  papeis: Papel[]; etiquetas: string[]; emails: Meio[]; telefones: Meio[]; enderecos: Endereco[]
}

export const FICHA_VAZIA: Ficha = { tipo: 'PF', nome: '', fantasia: '', documento: '', ie: '', ieUf: '', observacao: '', guardarAte: '', papeis: [], etiquetas: [], emails: [], telefones: [], enderecos: [] }

export const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const enxugar = (t: string) => t.trim().replace(/\s+/g, ' ')

export const normalizarEmail = (t: string) => t.trim().toLowerCase()
export const emailValido = (t: string) => /^[^\s@,;<>()"]+@[^\s@,;<>()".]+(\.[^\s@,;<>()".]+)+$/.test(t) && t.length <= 254
/** "ana+loja@x" e "ana@x" caem na mesma caixa. */
export const chaveEmail = (t: string) => normalizarEmail(t).replace(/\+[^@]*(?=@)/, '')

const DDDS = new Set('11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99'.split(' '))

/** Brasil: DDD + número, com o nono dígito posto em celular antigo. Outro país: "+" e os dígitos. null se não for telefone. */
export function normalizarTelefone(texto: string): string | null {
  const internacional = /^\s*(\+|00)/.test(texto)
  let d = texto.replace(/\D/g, '')
  if (internacional) {
    d = d.replace(/^00/, '')
    if (!d.startsWith('55')) return d.length >= 8 && d.length <= 15 ? `+${d}` : null
    d = d.slice(2)
  } else if (d.length >= 12 && d.startsWith('55')) d = d.slice(2)
  // 0 + operadora (2 dígitos) + DDD + número, ou só 0 + DDD + número.
  if (d.startsWith('0')) d = d.length >= 13 ? d.slice(3) : d.slice(1)
  if (d.length === 10 && /[6-9]/.test(d[2]!)) d = `${d.slice(0, 2)}9${d.slice(2)}`
  if (!DDDS.has(d.slice(0, 2))) return null
  return d.length === 11 ? (d[2] === '9' ? d : null) : d.length === 10 && /[2-5]/.test(d[2]!) ? d : null
}
export function formatarTelefone(v: string) {
  if (v.startsWith('+')) return v
  return `(${v.slice(0, 2)}) ${v.slice(2, -4)}-${v.slice(-4)}`
}
export const formatarCep = (v: string) => (v.length === 8 ? `${v.slice(0, 5)}-${v.slice(5)}` : v)

const simples = (t: string) => semAcento(t).replace(/[^a-z0-9]/g, '')
export const chaveEndereco = (e: Endereco) => (e.cep ? `${e.cep}|${simples(e.numero)}|${simples(e.complemento)}` : [e.logradouro, e.numero, e.complemento, e.cidade, e.uf].map(simples).join('|'))
export const linhaEndereco = (e: Endereco) =>
  [[e.logradouro, e.numero].filter(Boolean).join(', '), e.complemento, e.bairro, [e.cidade, e.uf].filter(Boolean).join('/'), formatarCep(e.cep)].filter(Boolean).join(', ')

const unicos = <T>(l: T[], chave: (x: T) => string) => { const v = new Set<string>(); return l.filter((x) => { const k = chave(x); if (v.has(k)) return false; v.add(k); return true }) }

export interface Entrada extends Omit<Ficha, 'papeis'> { papeis: string[] }

/** Normaliza e valida. É a mesma porta para o formulário e para a importação. */
export function montarFicha(e: Entrada): { ficha: Ficha; erros: string[] } {
  const erros: string[] = []
  const nome = enxugar(e.nome)
  if (nome.length < 2) erros.push('Nome é obrigatório')
  let tipo = e.tipo
  let documento = ''
  if (e.documento.trim()) {
    const a = analisarDocumento(e.documento)
    if (!a.ok) erros.push(a.motivo)
    else { documento = a.valor; tipo = a.tipo }
  }
  let ie = ''
  let ieUf = ''
  if (e.ie.trim()) {
    const a = analisarInscricao(e.ie, e.ieUf)
    if (!a.ok) erros.push(a.motivo)
    else { ie = a.valor; ieUf = a.valor === 'ISENTO' ? '' : e.ieUf }
  }
  const emails: Meio[] = []
  for (const m of e.emails) {
    if (!m.valor.trim()) continue
    const valor = normalizarEmail(m.valor)
    if (emailValido(valor)) emails.push({ valor, rotulo: enxugar(m.rotulo) })
    else erros.push(`E-mail inválido: ${m.valor.trim()}`)
  }
  const telefones: Meio[] = []
  for (const m of e.telefones) {
    if (!m.valor.trim()) continue
    const valor = normalizarTelefone(m.valor)
    if (valor) telefones.push({ valor, rotulo: enxugar(m.rotulo) })
    else erros.push(`Telefone inválido ou sem DDD: ${m.valor.trim()}`)
  }
  const enderecos: Endereco[] = []
  for (const x of e.enderecos) {
    const n = Object.fromEntries(Object.entries(x).map(([k, v]) => [k, enxugar(v)])) as unknown as Endereco
    if (!n.cep && !n.logradouro && !n.cidade) continue
    n.cep = n.cep.replace(/\D/g, '')
    n.uf = n.uf.toUpperCase()
    if (n.cep && n.cep.length !== 8) erros.push('CEP tem 8 números')
    if (n.uf && !(UFS as readonly string[]).includes(n.uf)) erros.push(`UF desconhecida: ${n.uf}`)
    enderecos.push(n)
  }
  if (e.guardarAte && !(/^\d{4}-\d{2}-\d{2}$/.test(e.guardarAte) && new Date(`${e.guardarAte}T00:00:00Z`).toJSON()?.startsWith(e.guardarAte))) erros.push('Data de guarda inválida')
  const papeis = PAPEIS.filter((p) => e.papeis.includes(p))
  if (!papeis.length) erros.push('Escolha ao menos um papel')
  return {
    erros,
    ficha: {
      tipo, nome, fantasia: tipo === 'PJ' ? enxugar(e.fantasia) : '', documento, ie, ieUf, observacao: e.observacao.trim(), guardarAte: e.guardarAte, papeis,
      etiquetas: unicos(e.etiquetas.map((t) => enxugar(t).toLowerCase()).filter(Boolean), semAcento),
      emails: unicos(emails, (m) => m.valor), telefones: unicos(telefones, (m) => m.valor), enderecos: unicos(enderecos, chaveEndereco),
    },
  }
}

/** Texto único para busca sem acento. Números entram só com dígitos. */
export const textoDeBusca = (f: Ficha) =>
  semAcento([f.nome, f.fantasia, f.documento, ...f.etiquetas, ...f.emails.map((m) => m.valor), ...f.telefones.map((m) => m.valor), ...f.enderecos.map((e) => e.cidade)].filter(Boolean).join(' '))

/** Letra do fichário. O que não começa por letra vai para "#". */
export const letraDe = (nome: string) => { const l = semAcento(nome).charAt(0).toUpperCase(); return /[A-Z]/.test(l) ? l : '#' }

export interface Mudanca { campo: string; de: string; para: string }
const CAMPOS: [string, (f: Ficha) => string][] = [
  ['Tipo', (f) => f.tipo], ['Nome', (f) => f.nome], ['Fantasia', (f) => f.fantasia], ['Documento', (f) => mascararDocumento(f.documento)],
  ['Inscrição', (f) => [f.ie, f.ieUf].filter(Boolean).join(' ')], ['Observação', (f) => f.observacao], ['Guardar até', (f) => f.guardarAte.split('-').reverse().join('/')],
  ['Papéis', (f) => f.papeis.join(', ')], ['Etiquetas', (f) => f.etiquetas.join(', ')],
  ['E-mails', (f) => f.emails.map((m) => m.valor).join(', ')], ['Telefones', (f) => f.telefones.map((m) => formatarTelefone(m.valor)).join(', ')],
  ['Endereços', (f) => f.enderecos.map(linhaEndereco).join('; ')],
]
export function diferencas(antes: Ficha, depois: Ficha): Mudanca[] {
  const m = CAMPOS.map(([campo, ver]) => ({ campo, de: ver(antes), para: ver(depois) })).filter((x) => x.de !== x.para)
  // A máscara esconde as pontas do CPF: dois CPFs diferentes podem ficar com o mesmo texto.
  if (antes.documento !== depois.documento && !m.some((x) => x.campo === 'Documento')) m.push({ campo: 'Documento', de: mascararDocumento(antes.documento), para: mascararDocumento(depois.documento) })
  return m
}
