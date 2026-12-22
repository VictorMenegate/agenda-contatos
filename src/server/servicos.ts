import { diferencas, montarFicha, type Entrada, type Ficha } from '../core/contato.ts'
import { completar, desfazer, mesclar, type Escolhas, type Lista } from '../core/mesclar.ts'
import { lerImportacao, type Mapa } from '../core/importar.ts'
import { anonimizar, impedimento } from '../core/lgpd.ts'
import type { Db } from './db.ts'
import { ErroDeRegra } from './erros.ts'
import { contato, contatos, evento, familia, gravar, historico, inserir, type Contato } from './repositorio.ts'

const VIVOS = "situacao IN ('ativo','arquivado')"
export const donoDoDocumento = (db: Db, doc: string) =>
  db.get<{ id: number; nome: string }>(`SELECT id, nome FROM contato WHERE documento = ? AND documento <> '' AND ${VIVOS} ORDER BY situacao, id LIMIT 1`, doc)

function validar(e: Entrada): Ficha {
  const { ficha, erros } = montarFicha(e)
  if (erros.length) throw new ErroDeRegra(erros.join('. '))
  return ficha
}
function documentoLivre(db: Db, doc: string) {
  const dono = donoDoDocumento(db, doc)
  if (dono) throw new ErroDeRegra(`Documento já cadastrado em ${dono.nome} (nº ${dono.id})`, 409)
}
function editavel(c: Contato, versao?: number) {
  if (c.situacao === 'mesclado') throw new ErroDeRegra(`Este contato foi mesclado no nº ${c.mescladoEm}`, 409)
  if (c.situacao === 'anonimizado') throw new ErroDeRegra('Contato anonimizado não muda mais', 409)
  if (versao !== undefined && c.versao !== versao) throw new ErroDeRegra(`${c.ficha.nome} mudou enquanto você olhava. Recarregue`, 409)
}

export const criar = (db: Db, agora: Date, e: Entrada, texto = 'Cadastrado') => db.tx(() => {
  const f = validar(e)
  documentoLivre(db, f.documento)
  const quando = agora.toISOString()
  const id = inserir(db, f, quando)
  evento(db, id, quando, texto)
  return id
})

/** Documento ausente quer dizer "não mexi": a tela recebe o CPF mascarado e não teria como devolvê-lo. */
export const editar = (db: Db, agora: Date, id: number, versao: number, e: Omit<Entrada, 'documento'> & { documento?: string }) => db.tx(() => {
  const c = contato(db, id)
  editavel(c, versao)
  const f = validar({ ...e, documento: e.documento ?? c.ficha.documento })
  if (f.documento !== c.ficha.documento) documentoLivre(db, f.documento)
  const m = diferencas(c.ficha, f)
  // Rótulo e ordem não aparecem no histórico, mas também se gravam.
  if (JSON.stringify(f) === JSON.stringify(c.ficha)) return
  gravar(db, id, f, agora.toISOString())
  evento(db, id, agora.toISOString(), 'Editado', m)
})

export const situar = (db: Db, agora: Date, id: number, situacao: 'ativo' | 'arquivado') => db.tx(() => {
  const c = contato(db, id)
  editavel(c)
  if (c.situacao === situacao) return
  db.run('UPDATE contato SET situacao = ?, versao = versao + 1, atualizado_em = ? WHERE id = ?', situacao, agora.toISOString(), id)
  evento(db, id, agora.toISOString(), situacao === 'ativo' ? 'Reativado' : 'Arquivado')
})

export interface PedidoMescla { vencedorId: number; perdedorId: number; versoes: Record<number, number>; escolhas: Escolhas; fora: Partial<Record<Lista, string[]>> }
export const mesclarContatos = (db: Db, agora: Date, p: PedidoMescla) => db.tx(() => {
  if (p.vencedorId === p.perdedorId) throw new ErroDeRegra('Escolha dois contatos diferentes')
  const [v, l] = [contato(db, p.vencedorId), contato(db, p.perdedorId)]
  for (const c of [v, l]) {
    editavel(c, p.versoes[c.id] ?? -1)
    if (c.situacao !== 'ativo') throw new ErroDeRegra(`${c.ficha.nome} está arquivado`, 409)
  }
  const depois = mesclar(v.ficha, l.ficha, p.escolhas, p.fora)
  if (!depois.papeis.length) throw new ErroDeRegra('Escolha ao menos um papel')
  const quando = agora.toISOString()
  gravar(db, v.id, depois, quando)
  db.run("UPDATE contato SET situacao = 'mesclado', mesclado_em = ?, versao = versao + 1, atualizado_em = ? WHERE id = ?", v.id, quando, l.id)
  db.run('DELETE FROM descarte WHERE a_id = ? AND b_id = ?', Math.min(v.id, l.id), Math.max(v.id, l.id))
  const { id } = db.run('INSERT INTO mesclagem (vencedor_id, perdedor_id, quando, antes, depois) VALUES (?, ?, ?, ?, ?)', v.id, l.id, quando, JSON.stringify(v.ficha), JSON.stringify(depois))
  evento(db, l.id, quando, `Mesclado no nº ${v.id}`)
  evento(db, v.id, quando, `Recebeu o nº ${l.id}`, diferencas(v.ficha, depois))
  return id
})

export const desfazerMesclagem = (db: Db, agora: Date, id: number) => db.tx(() => {
  const m = db.get<{ vencedor_id: number; perdedor_id: number; antes: string | null; depois: string | null; desfeita_em: string | null }>('SELECT * FROM mesclagem WHERE id = ?', id)
  if (!m) throw new ErroDeRegra('Mesclagem não encontrada', 404)
  if (m.desfeita_em) throw new ErroDeRegra('Já foi desfeita', 409)
  if (!m.antes || !m.depois) throw new ErroDeRegra('Os dados desta mesclagem foram apagados a pedido do titular', 409)
  const v = contato(db, m.vencedor_id)
  if (v.situacao === 'mesclado') throw new ErroDeRegra(`Desfaça antes a mesclagem no nº ${v.mescladoEm}`, 409)
  const ultima = db.get<{ id: number }>('SELECT max(id) id FROM mesclagem WHERE vencedor_id = ? AND desfeita_em IS NULL', v.id)!.id
  if (ultima !== id) throw new ErroDeRegra('Desfaça antes a mesclagem mais recente deste contato', 409)
  const r = desfazer(JSON.parse(m.antes) as Ficha, JSON.parse(m.depois) as Ficha, v.ficha)
  const quando = agora.toISOString()
  gravar(db, v.id, r.ficha, quando)
  db.run("UPDATE contato SET situacao = 'ativo', mesclado_em = NULL, versao = versao + 1, atualizado_em = ? WHERE id = ?", quando, m.perdedor_id)
  // Desfeita, não precisa mais dos retratos: guardar seria manter cópia de dado pessoal sem uso.
  db.run('UPDATE mesclagem SET desfeita_em = ?, antes = NULL, depois = NULL WHERE id = ?', quando, id)
  evento(db, m.perdedor_id, quando, `Separado do nº ${v.id}`)
  evento(db, v.id, quando, `Devolveu o nº ${m.perdedor_id}`, diferencas(v.ficha, r.ficha))
  return { mantidos: r.mantidos, vencedorId: v.id, perdedorId: m.perdedor_id }
})

export const descartarPar = (db: Db, agora: Date, x: number, y: number) => db.tx(() => {
  const [a, b] = [Math.min(x, y), Math.max(x, y)]
  if (a === b) throw new ErroDeRegra('Escolha dois contatos diferentes')
  contato(db, a); contato(db, b)
  if (!db.run('INSERT OR IGNORE INTO descarte VALUES (?, ?, ?)', a, b, agora.toISOString()).mudou) return
  evento(db, a, agora.toISOString(), `Marcado como diferente do nº ${b}`)
  evento(db, b, agora.toISOString(), `Marcado como diferente do nº ${a}`)
})
export const reabrirPar = (db: Db, agora: Date, x: number, y: number) => db.tx(() => {
  const [a, b] = [Math.min(x, y), Math.max(x, y)]
  if (!db.run('DELETE FROM descarte WHERE a_id = ? AND b_id = ?', a, b).mudou) throw new ErroDeRegra('Par não encontrado', 404)
  evento(db, a, agora.toISOString(), `Comparação com o nº ${b} reaberta`)
})

export const lerArquivo = (db: Db, csv: string, mapa?: Mapa) => {
  const l = lerImportacao(csv, (d) => donoDoDocumento(db, d)?.id, mapa)
  if (l.cabecalho.length < 2 || !l.linhas.length) throw new ErroDeRegra('O arquivo precisa de cabeçalho e ao menos uma linha')
  if (l.linhas.length > 5000) throw new ErroDeRegra('São até 5.000 linhas por arquivo')
  const contagem = new Map<string, number>()
  for (const m of l.mapa) if (m) contagem.set(m, (contagem.get(m) ?? 0) + 1)
  for (const [d, n] of contagem) if (n > 1 && !['email', 'telefone', 'papeis', 'etiquetas', 'observacao'].includes(d)) throw new ErroDeRegra('Duas colunas apontam para o mesmo campo')
  return l
}
export const importar = (db: Db, agora: Date, p: { arquivo: string; csv: string; mapa?: Mapa; existentes: 'ignorar' | 'completar' }) => db.tx(() => {
  const { linhas } = lerArquivo(db, p.csv, p.mapa)
  const quando = agora.toISOString()
  const r = { criados: 0, completados: 0, ignorados: 0, erros: 0 }
  for (const l of linhas) {
    if (l.situacao === 'erro') r.erros++
    else if (l.situacao === 'novo') {
      evento(db, inserir(db, l.ficha, quando), quando, `Importado de ${p.arquivo}, linha ${l.n}`)
      r.criados++
    } else if (l.situacao === 'existe' && p.existentes === 'completar') {
      const c = contato(db, l.contatoId!)
      const f = completar(c.ficha, l.ficha)
      const m = diferencas(c.ficha, f)
      if (!m.length) { r.ignorados++; continue }
      gravar(db, c.id, f, quando)
      evento(db, c.id, quando, `Completado por ${p.arquivo}, linha ${l.n}`, m)
      r.completados++
    } else r.ignorados++
  }
  db.run('INSERT INTO importacao (arquivo, quando, criados, completados, ignorados, erros) VALUES (?, ?, ?, ?, ?, ?)', p.arquivo, quando, r.criados, r.completados, r.ignorados, r.erros)
  return r
})

/** Segue as mesclagens até o contato que está valendo. */
export function raizDe(db: Db, id: number): Contato {
  let c = contato(db, id)
  while (c.mescladoEm) c = contato(db, c.mescladoEm)
  return c
}

/** Tudo o que existe sobre a pessoa, inclusive o que veio de fichas mescladas nela. */
export const dadosDoTitular = (db: Db, agora: Date, id: number, protocolo: string) => db.tx(() => {
  const c = raizDe(db, id)
  if (c.ficha.tipo !== 'PF') throw new ErroDeRegra('Só pessoa física é titular de dados')
  if (c.situacao === 'anonimizado') throw new ErroDeRegra('Não há mais dados pessoais deste contato', 409)
  const ids = familia(db, c.id)
  const quando = agora.toISOString()
  db.run("INSERT INTO pedido_titular (contato_id, tipo, quando, protocolo) VALUES (?, 'exportação', ?, ?)", c.id, quando, protocolo)
  evento(db, c.id, quando, 'Dados entregues ao titular')
  return {
    geradoEm: quando, contato: { numero: c.id, cadastradoEm: c.criadoEm, atualizadoEm: c.atualizadoEm, ...c.ficha },
    fichasMescladas: ids.filter((x) => x !== c.id).map((x) => { const y = contato(db, x); return { numero: x, cadastradoEm: y.criadoEm, ...y.ficha } }),
    historico: historico(db, ids).map(({ contatoId, quando: q, texto, mudancas }) => ({ contato: contatoId, quando: q, texto, mudancas })),
  }
})

export const anonimizarTitular = (db: Db, agora: Date, id: number, protocolo: string) => db.tx(() => {
  const c = raizDe(db, id)
  if (c.situacao === 'anonimizado') throw new ErroDeRegra('Já está anonimizado', 409)
  const motivo = impedimento(c.ficha, agora)
  if (motivo) throw new ErroDeRegra(motivo, 409)
  const quando = agora.toISOString()
  const ids = familia(db, c.id)
  // Mesclagem desfeita deixa valores desta pessoa no histórico de quem a recebeu, e de quem recebeu este.
  const ligados = db.all<{ id: number }>(`WITH RECURSIVE f(id) AS (SELECT value FROM json_each(?) UNION SELECT m.vencedor_id FROM mesclagem m JOIN f ON m.perdedor_id = f.id) SELECT id FROM f`, JSON.stringify(ids)).map((l) => l.id)
  db.run("UPDATE evento SET mudancas = '[]' WHERE contato_id IN (SELECT value FROM json_each(?)) AND (texto LIKE 'Recebeu o nº %' OR texto LIKE 'Devolveu o nº %')", JSON.stringify(ligados))
  for (const x of ids) {
    const m = contato(db, x)
    gravar(db, x, anonimizar(m.ficha, x), quando)
    db.run("UPDATE contato SET situacao = 'anonimizado', mesclado_em = NULL WHERE id = ?", x)
    db.run("UPDATE evento SET mudancas = '[]' WHERE contato_id = ?", x)
    db.run('UPDATE mesclagem SET antes = NULL, depois = NULL, expurgada_em = ? WHERE (vencedor_id = ? OR perdedor_id = ?) AND antes IS NOT NULL', quando, x, x)
    evento(db, x, quando, 'Anonimizado a pedido do titular')
  }
  db.run("INSERT INTO pedido_titular (contato_id, tipo, quando, protocolo) VALUES (?, 'anonimização', ?, ?)", c.id, quando, protocolo)
  return ids.length
})

export const ativos = (db: Db) => contatos(db, "situacao = 'ativo'")
