import { letraDe, textoDeBusca, type Endereco, type Ficha, type Meio, type Mudanca, type Papel } from '../core/contato.ts'
import type { Tipo } from '../core/documento.ts'
import type { Db } from './db.ts'
import { ErroDeRegra } from './erros.ts'

export type SituacaoContato = 'ativo' | 'arquivado' | 'mesclado' | 'anonimizado'
export interface Contato { id: number; ficha: Ficha; situacao: SituacaoContato; mescladoEm: number | null; versao: number; criadoEm: string; atualizadoEm: string }

interface LinhaContato {
  id: number; tipo: Tipo; nome: string; fantasia: string; documento: string; ie: string; ie_uf: string; observacao: string; guardar_ate: string
  situacao: SituacaoContato; mesclado_em: number | null; versao: number; criado_em: string; atualizado_em: string
}

const agrupar = <T extends { contato_id: number }>(l: T[]) => {
  const m = new Map<number, T[]>()
  for (const x of l) { const g = m.get(x.contato_id); if (g) g.push(x); else m.set(x.contato_id, [x]) }
  return (id: number) => m.get(id) ?? []
}

/** Carrega contatos com os filhos em cinco consultas, seja um ou mil. "onde" é SQL fixo do código, nunca texto de fora. */
export function contatos(db: Db, onde: string, ...p: (string | number)[]): Contato[] {
  const linhas = db.all<LinhaContato>(`SELECT * FROM contato WHERE ${onde} ORDER BY busca, id`, ...p)
  if (!linhas.length) return []
  const ids = JSON.stringify(linhas.map((l) => l.id))
  const filhos = <T extends { contato_id: number }>(tabela: string, ordem: string) =>
    agrupar(db.all<T>(`SELECT * FROM ${tabela} WHERE contato_id IN (SELECT value FROM json_each(?)) ORDER BY contato_id, ${ordem}`, ids))
  const papeis = filhos<{ contato_id: number; papel: Papel }>('papel', "CASE papel WHEN 'cliente' THEN 0 WHEN 'fornecedor' THEN 1 WHEN 'transportador' THEN 2 ELSE 3 END")
  const etiquetas = filhos<{ contato_id: number; etiqueta: string }>('etiqueta', 'ordem')
  const meios = filhos<{ contato_id: number; tipo: string } & Meio>('meio', 'ordem')
  const enderecos = filhos<{ contato_id: number; ordem: number } & Endereco>('endereco', 'ordem')
  const doTipo = (id: number, tipo: string) => meios(id).filter((m) => m.tipo === tipo).map(({ valor, rotulo }) => ({ valor, rotulo }))
  return linhas.map((l) => ({
    id: l.id, situacao: l.situacao, mescladoEm: l.mesclado_em, versao: l.versao, criadoEm: l.criado_em, atualizadoEm: l.atualizado_em,
    ficha: {
      tipo: l.tipo, nome: l.nome, fantasia: l.fantasia, documento: l.documento, ie: l.ie, ieUf: l.ie_uf, observacao: l.observacao, guardarAte: l.guardar_ate,
      papeis: papeis(l.id).map((x) => x.papel), etiquetas: etiquetas(l.id).map((x) => x.etiqueta), emails: doTipo(l.id, 'email'), telefones: doTipo(l.id, 'telefone'),
      enderecos: enderecos(l.id).map(({ contato_id: _c, ordem: _o, ...e }) => e),
    },
  }))
}

export function contato(db: Db, id: number): Contato {
  const c = contatos(db, 'id = ?', id)[0]
  if (!c) throw new ErroDeRegra('Contato não encontrado', 404)
  return c
}

function gravarFilhos(db: Db, id: number, f: Ficha) {
  for (const t of ['papel', 'etiqueta', 'meio', 'endereco']) db.run(`DELETE FROM ${t} WHERE contato_id = ?`, id)
  for (const p of f.papeis) db.run('INSERT INTO papel VALUES (?, ?)', id, p)
  f.etiquetas.forEach((e, i) => db.run('INSERT INTO etiqueta (contato_id, ordem, etiqueta) VALUES (?, ?, ?)', id, i, e))
  for (const [tipo, lista] of [['email', f.emails], ['telefone', f.telefones]] as const) {
    lista.forEach((m, i) => db.run('INSERT INTO meio (contato_id, tipo, ordem, valor, rotulo) VALUES (?, ?, ?, ?, ?)', id, tipo, i, m.valor, m.rotulo))
  }
  f.enderecos.forEach((e, i) => db.run(
    'INSERT INTO endereco (contato_id, ordem, rotulo, cep, logradouro, numero, complemento, bairro, cidade, uf) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id, i, e.rotulo, e.cep, e.logradouro, e.numero, e.complemento, e.bairro, e.cidade, e.uf))
}

export function inserir(db: Db, f: Ficha, quando: string): number {
  const { id } = db.run(
    'INSERT INTO contato (tipo, nome, letra, fantasia, documento, ie, ie_uf, observacao, guardar_ate, busca, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    f.tipo, f.nome, letraDe(f.nome), f.fantasia, f.documento, f.ie, f.ieUf, f.observacao, f.guardarAte, textoDeBusca(f), quando, quando)
  gravarFilhos(db, id, f)
  return id
}

export function gravar(db: Db, id: number, f: Ficha, quando: string) {
  db.run(
    'UPDATE contato SET tipo = ?, nome = ?, letra = ?, fantasia = ?, documento = ?, ie = ?, ie_uf = ?, observacao = ?, guardar_ate = ?, busca = ?, atualizado_em = ?, versao = versao + 1 WHERE id = ?',
    f.tipo, f.nome, letraDe(f.nome), f.fantasia, f.documento, f.ie, f.ieUf, f.observacao, f.guardarAte, textoDeBusca(f), quando, id)
  gravarFilhos(db, id, f)
}

/** Toda escrita deixa um evento: além do histórico, o último id diz se o cálculo de duplicados ainda vale. */
export const evento = (db: Db, id: number, quando: string, texto: string, mudancas: Mudanca[] = []) =>
  db.run('INSERT INTO evento (contato_id, quando, texto, mudancas) VALUES (?, ?, ?, ?)', id, quando, texto, JSON.stringify(mudancas))

/** O contato e tudo o que foi mesclado nele, em qualquer profundidade. */
export const familia = (db: Db, id: number) =>
  db.all<{ id: number }>('WITH RECURSIVE f(id) AS (SELECT ? UNION SELECT c.id FROM contato c JOIN f ON c.mesclado_em = f.id) SELECT id FROM f ORDER BY id', id).map((l) => l.id)

export interface Evento { id: number; contatoId: number; quando: string; texto: string; mudancas: Mudanca[] }
export const historico = (db: Db, ids: number[]): Evento[] =>
  db.all<{ id: number; contato_id: number; quando: string; texto: string; mudancas: string }>(
    'SELECT * FROM evento WHERE contato_id IN (SELECT value FROM json_each(?)) ORDER BY quando DESC, id DESC', JSON.stringify(ids),
  ).map((e) => ({ id: e.id, contatoId: e.contato_id, quando: e.quando, texto: e.texto, mudancas: JSON.parse(e.mudancas) as Mudanca[] }))
