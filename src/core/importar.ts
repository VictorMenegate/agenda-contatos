import { FICHA_VAZIA, formatarCep, formatarTelefone, montarFicha, PAPEIS, semAcento, type Endereco, type Entrada, type Ficha, type Papel } from './contato.ts'
import { desprotegerCelula, detectarSeparador, lerCsv } from './csv.ts'
import { analisarDocumento, formatarDocumento, limparDocumento, mascararDocumento } from './documento.ts'

export const DESTINOS = {
  nome: 'Nome', fantasia: 'Fantasia', tipo: 'Tipo', documento: 'CPF ou CNPJ', ie: 'Inscrição estadual', ieUf: 'UF da inscrição', email: 'E-mail', telefone: 'Telefone',
  papeis: 'Papéis', etiquetas: 'Etiquetas', cep: 'CEP', logradouro: 'Rua', numero: 'Número', complemento: 'Complemento', bairro: 'Bairro', cidade: 'Cidade', uf: 'UF', observacao: 'Observação',
} as const
export type Destino = keyof typeof DESTINOS
export type Mapa = (Destino | null)[]
/** Estes aceitam mais de uma coluna do arquivo. */
export const REPETIVEIS: Destino[] = ['email', 'telefone', 'papeis', 'etiquetas', 'observacao']

const SINONIMOS: Record<Destino, string> = {
  nome: 'nome|nome completo|razao social|razao|cliente|contato|nome razao social|name', fantasia: 'fantasia|nome fantasia|apelido', tipo: 'tipo|tipo pessoa|tipo de pessoa|pessoa',
  documento: 'documento|cpf|cnpj|cpf cnpj|cnpj cpf|cpf ou cnpj|doc', ie: 'ie|inscricao estadual|inscricao|insc estadual', ieUf: 'uf da inscricao|uf ie|ie uf',
  email: 'email|e mail|email 2|e mail 2|correio eletronico', telefone: 'telefone|telefone 2|fone|celular|whatsapp|tel|telefones|fone 2', papeis: 'papel|papeis|relacao|categoria', etiquetas: 'etiqueta|etiquetas|tags|tag|grupo',
  cep: 'cep|codigo postal', logradouro: 'rua|endereco|logradouro', numero: 'numero|num|n|nro', complemento: 'complemento|compl', bairro: 'bairro', cidade: 'cidade|municipio', uf: 'uf|estado', observacao: 'observacao|observacoes|obs|notas',
}
const chave = (t: string) => semAcento(t).replace(/[^a-z0-9]+/g, ' ').trim()

export function mapearColunas(cabecalho: string[]): Mapa {
  const usados = new Set<Destino>()
  return cabecalho.map((c) => {
    const achado = (Object.keys(SINONIMOS) as Destino[]).find((d) => SINONIMOS[d].split('|').includes(chave(c)))
    if (!achado || (usados.has(achado) && !REPETIVEIS.includes(achado))) return null
    usados.add(achado)
    return achado
  })
}

const PAPEL: Record<string, Papel> = { cliente: 'cliente', clientes: 'cliente', fornecedor: 'fornecedor', fornecedora: 'fornecedor', forn: 'fornecedor', transportador: 'transportador', transportadora: 'transportador', parceiro: 'parceiro', parceira: 'parceiro' }

export type Situacao = 'novo' | 'existe' | 'repetida' | 'erro'
export interface LinhaLida { n: number; campos: string[]; ficha: Ficha; erros: string[]; avisos: string[]; situacao: Situacao; contatoId?: number }
export interface Leitura { separador: string; cabecalho: string[]; mapa: Mapa; linhas: LinhaLida[] }

/** Recupera o zero à esquerda que a planilha come, só quando o dígito verificador confirma. */
function recuperarDocumento(texto: string, avisos: string[]): string {
  const v = limparDocumento(texto)
  if (/^\d{8,13}$/.test(v) && !analisarDocumento(v).ok) {
    for (const tamanho of [11, 14]) {
      const cheio = v.padStart(tamanho, '0')
      if (v.length < tamanho && tamanho - v.length <= 3 && analisarDocumento(cheio).ok) { avisos.push('Zero à esquerda do documento recuperado'); return cheio }
    }
  }
  return texto
}

function lerLinha(campos: string[], mapa: Mapa): Pick<LinhaLida, 'ficha' | 'erros' | 'avisos'> {
  const erros: string[] = []
  const avisos: string[] = []
  const de = (d: Destino) => mapa.flatMap((m, i) => (m === d ? [desprotegerCelula((campos[i] ?? '').trim())] : [])).filter(Boolean)
  const um = (d: Destino) => de(d)[0] ?? ''
  let documento = um('documento')
  if (/^\d+([.,]\d+)?e\+?\d+$/i.test(documento)) { erros.push('A planilha trocou o documento por notação científica'); documento = '' }
  else documento = recuperarDocumento(documento, avisos)
  const papeis = de('papeis').flatMap((t) => t.split(/[,;|/]/)).map((t) => t.trim()).filter(Boolean)
  const conhecidos = papeis.flatMap((p) => PAPEL[chave(p)] ?? [])
  if (conhecidos.length < papeis.length) avisos.push('Papel desconhecido ignorado')
  const nome = um('nome') || um('fantasia')
  const tipo = /^(pj|j|juridica|pessoa juridica|empresa)$/.test(chave(um('tipo'))) || (!um('tipo') && /\b(ltda|eireli|epp|s\.?\/?a|me|mei)\.?$/i.test(nome)) ? 'PJ' : 'PF'
  const uf = um('uf')
  const endereco: Endereco = { rotulo: '', cep: um('cep'), logradouro: um('logradouro'), numero: um('numero'), complemento: um('complemento'), bairro: um('bairro'), cidade: um('cidade'), uf }
  const cepNumeros = endereco.cep.replace(/\D/g, '')
  if (cepNumeros.length === 7) { endereco.cep = `0${cepNumeros}`; avisos.push('Zero à esquerda do CEP recuperado') }
  const entrada: Entrada = {
    ...FICHA_VAZIA, tipo, nome, fantasia: um('fantasia'), documento, ie: um('ie'), ieUf: (um('ieUf') || uf).toUpperCase(), observacao: de('observacao').join('\n'),
    papeis: conhecidos.length ? conhecidos : ['cliente'], etiquetas: de('etiquetas').flatMap((t) => t.split(/[,;|]/)),
    emails: de('email').flatMap((t) => t.split(/[,;\s]+/)).map((valor) => ({ valor, rotulo: '' })), telefones: de('telefone').flatMap((t) => t.split(/[;/|]/)).map((valor) => ({ valor, rotulo: '' })), enderecos: [endereco],
  }
  const m = montarFicha(entrada)
  if (!documento && !erros.length) avisos.push('Sem documento')
  return { ficha: m.ficha, erros: [...erros, ...m.erros], avisos }
}

/** Lê e classifica sem gravar nada. "porDocumento" acha quem já está na base. */
export function lerImportacao(texto: string, porDocumento: (doc: string) => number | undefined, mapaDado?: Mapa): Leitura {
  const separador = detectarSeparador(texto)
  const [topo, ...resto] = lerCsv(texto, separador)
  const cabecalho = (topo?.campos ?? []).map((c) => c.trim())
  const mapa = cabecalho.map((_, i) => (mapaDado ? mapaDado[i] ?? null : mapearColunas(cabecalho)[i] ?? null))
  const vistos = new Map<string, number>()
  const linhas = resto.map(({ n, campos }): LinhaLida => {
    const l = lerLinha(campos, mapa)
    if (campos.length > cabecalho.length) l.erros.push(`Linha com ${campos.length} colunas; o cabeçalho tem ${cabecalho.length}`)
    const base = { n, campos, ...l }
    if (l.erros.length) return { ...base, situacao: 'erro' }
    const doc = l.ficha.documento
    if (doc && vistos.has(doc)) return { ...base, avisos: [...l.avisos, `Mesmo documento da linha ${vistos.get(doc)}`], situacao: 'repetida' }
    if (doc) vistos.set(doc, n)
    const contatoId = doc ? porDocumento(doc) : undefined
    return contatoId ? { ...base, situacao: 'existe', contatoId } : { ...base, situacao: 'novo' }
  })
  return { separador, cabecalho, mapa, linhas }
}

/** Cabeçalho e linhas no formato que a própria importação lê de volta. */
export function planilha(fichas: Ficha[], docCompleto: boolean): string[][] {
  const colunas = (Object.keys(DESTINOS) as Destino[]).flatMap((d) => (d === 'telefone' || d === 'email' ? [d, d] : [d]))
  const nomes = colunas.map((d, i) => (colunas.indexOf(d) < i ? `${DESTINOS[d]} 2` : DESTINOS[d]))
  return [nomes, ...fichas.map((f) => {
    const e = f.enderecos[0]
    const [e1 = '', e2 = ''] = f.emails.map((m) => m.valor)
    const [t1 = '', t2 = ''] = f.telefones.map((m) => formatarTelefone(m.valor))
    return [f.nome, f.fantasia, f.tipo, docCompleto ? formatarDocumento(f.documento) : mascararDocumento(f.documento), f.ie, f.ieUf, e1, e2, t1, t2,
      PAPEIS.filter((p) => f.papeis.includes(p)).join(', '), f.etiquetas.join(', '), formatarCep(e?.cep ?? ''), e?.logradouro ?? '', e?.numero ?? '', e?.complemento ?? '', e?.bairro ?? '', e?.cidade ?? '', e?.uf ?? '', f.observacao]
  })]
}
