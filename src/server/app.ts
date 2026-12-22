import { Hono } from 'hono'
import { z } from 'zod'
import { formatarTelefone, normalizarTelefone, PAPEIS, semAcento } from '../core/contato.ts'
import { gerarCsv } from '../core/csv.ts'
import { analisarDocumento, limparDocumento, mascararDocumento } from '../core/documento.ts'
import { detectar, pontuar, type Resultado } from '../core/duplicados.ts'
import { DESTINOS, planilha, type Destino } from '../core/importar.ts'
import { impedimento } from '../core/lgpd.ts'
import { GRUPOS, NOMES_LISTA, sugerir, type Grupo, type Lado, type Lista } from '../core/mesclar.ts'
import type { Db } from './db.ts'
import { ErroDeRegra, tratarErros } from './erros.ts'
import { contato, contatos, evento, familia, historico, type Contato } from './repositorio.ts'
import * as s from './servicos.ts'

z.config(z.locales.pt())
const texto = (max = 200) => z.string().max(max).default('')
const meio = z.object({ valor: z.string().max(254), rotulo: texto(40) })
const corpoFicha = z.object({
  tipo: z.enum(['PF', 'PJ']), nome: z.string().max(200), fantasia: texto(), documento: z.string().max(30).optional(), ie: texto(30), ieUf: texto(2), observacao: texto(2000), guardarAte: texto(10),
  papeis: z.array(z.enum(PAPEIS)), etiquetas: z.array(z.string().max(40)).max(20).default([]), emails: z.array(meio).max(20).default([]), telefones: z.array(meio).max(20).default([]),
  enderecos: z.array(z.object({ rotulo: texto(40), cep: texto(10), logradouro: texto(), numero: texto(20), complemento: texto(), bairro: texto(), cidade: texto(), uf: texto(2) })).max(10).default([]),
})
const numeroId = z.coerce.number().int().positive()
const dupla = z.object({ a: numeroId, b: numeroId })
const arquivoCsv = z.object({ csv: z.string().min(1).max(3_000_000), mapa: z.array(z.enum(Object.keys(DESTINOS) as [Destino, ...Destino[]]).nullable()).max(200).optional() })
const filtros = z.object({
  q: texto(), papel: z.enum(PAPEIS).optional(), etiqueta: z.string().optional(), letra: z.string().max(1).optional(),
  situacao: z.enum(['ativo', 'arquivado']).default('ativo'), limite: z.coerce.number().int().min(1).max(5000).default(200),
})

const resumo = (c: Contato) => ({
  id: c.id, tipo: c.ficha.tipo, nome: c.ficha.nome, fantasia: c.ficha.fantasia, documento: mascararDocumento(c.ficha.documento), papeis: c.ficha.papeis, situacao: c.situacao, versao: c.versao, criadoEm: c.criadoEm,
  email: c.ficha.emails[0]?.valor ?? '', telefone: formatarTelefone(c.ficha.telefones[0]?.valor ?? ''), cidade: [c.ficha.enderecos[0]?.cidade, c.ficha.enderecos[0]?.uf].filter(Boolean).join('/'),
})
export type Resumo = ReturnType<typeof resumo>
const semDocumento = (c: Contato) => ({ ...c, ficha: { ...c.ficha, documento: mascararDocumento(c.ficha.documento) } })

export function createApp(db: Db, relogio: () => Date = () => new Date()) {
  const app = new Hono()
  tratarErros(app)

  let guardado: { ate: number; r: Resultado; ativos: Map<number, Contato> } | undefined
  function duplicados() {
    const ate = db.get<{ n: number }>('SELECT coalesce(max(id), 0) n FROM evento')!.n
    if (guardado?.ate !== ate) {
      const lista = s.ativos(db)
      guardado = { ate, r: detectar(lista), ativos: new Map(lista.map((c) => [c.id, c])) }
    }
    const fora = new Set(db.all<{ a_id: number; b_id: number }>('SELECT a_id, b_id FROM descarte').map((d) => `${d.a_id}-${d.b_id}`))
    return { ...guardado.r, ativos: guardado.ativos, abertos: guardado.r.pares.filter((p) => !fora.has(`${p.a}-${p.b}`)) }
  }

  function filtrar(consulta: Record<string, string | undefined>, comLetra: boolean) {
    const f = filtros.parse(consulta)
    const onde = ['situacao = ?']
    const p: (string | number)[] = [f.situacao]
    for (const termo of semAcento(f.q).split(/\s+/).filter(Boolean)) {
      // "(11) 90000-0001" e "999.999" também acham: sem a pontuação, sobra o que está gravado.
      const numeros = /^[\d().\-/+]+$/.test(termo) ? termo.replace(/\D/g, '') : ''
      onde.push("busca LIKE ? ESCAPE '\\'")
      p.push(`%${(numeros || termo).replace(/[\\%_]/g, '\\$&')}%`)
    }
    if (f.papel) { onde.push('id IN (SELECT contato_id FROM papel WHERE papel = ?)'); p.push(f.papel) }
    if (f.etiqueta) { onde.push('id IN (SELECT contato_id FROM etiqueta WHERE etiqueta = ?)'); p.push(f.etiqueta) }
    if (f.letra && comLetra) { onde.push('letra = ?'); p.push(f.letra) }
    return { onde: onde.join(' AND '), p, limite: f.limite }
  }

  app.get('/api/resumo', (c) => c.json({
    contatos: db.get<{ n: number }>("SELECT count(*) n FROM contato WHERE situacao = 'ativo'")!.n, duplicados: duplicados().abertos.length,
    etiquetas: db.all<{ etiqueta: string }>("SELECT e.etiqueta FROM etiqueta e JOIN contato c ON c.id = e.contato_id WHERE c.situacao IN ('ativo','arquivado') GROUP BY 1 ORDER BY 1").map((e) => e.etiqueta),
  }))

  app.get('/api/contatos', (c) => {
    const { onde, p, limite } = filtrar(c.req.query(), true)
    const semLetra = filtrar(c.req.query(), false)
    const letras = db.all<{ letra: string; n: number }>(`SELECT letra, count(*) n FROM contato WHERE ${semLetra.onde} GROUP BY letra ORDER BY letra`, ...semLetra.p)
    const total = db.get<{ n: number }>(`SELECT count(*) n FROM contato WHERE ${onde}`, ...p)!.n
    return c.json({ total, letras, contatos: contatos(db, `id IN (SELECT id FROM contato WHERE ${onde} ORDER BY busca, id LIMIT ?)`, ...p, limite).map(resumo) })
  })

  app.get('/api/contatos/:id', (c) => {
    const x = contato(db, numeroId.parse(c.req.param('id')))
    const { abertos, ativos } = duplicados()
    const parecidos = abertos.filter((p) => p.a === x.id || p.b === x.id).map((p) => ({ ...resumo(ativos.get(p.a === x.id ? p.b : p.a)!), pontos: p.pontos, nivel: p.nivel }))
    return c.json({ ...semDocumento(x), parecidos, absorvidos: familia(db, x.id).filter((i) => i !== x.id), historico: historico(db, familia(db, x.id)), impedimento: impedimento(x.ficha, relogio()) })
  })
  app.post('/api/contatos', async (c) => {
    const e = corpoFicha.parse(await c.req.json())
    return c.json({ id: s.criar(db, relogio(), { ...e, documento: e.documento ?? '' }) }, 201)
  })
  app.put('/api/contatos/:id', async (c) => {
    const { versao, ...e } = corpoFicha.extend({ versao: z.number().int() }).parse(await c.req.json())
    s.editar(db, relogio(), numeroId.parse(c.req.param('id')), versao, e)
    return c.json({ ok: true })
  })
  app.post('/api/contatos/:id/documento', (c) => {
    const x = contato(db, numeroId.parse(c.req.param('id')))
    if (x.ficha.tipo === 'PF' && x.ficha.documento) evento(db, x.id, relogio().toISOString(), 'CPF revelado na tela')
    return c.json({ documento: x.ficha.documento })
  })
  app.post('/api/contatos/:id/situacao', async (c) => {
    const { situacao } = z.object({ situacao: z.enum(['ativo', 'arquivado']) }).parse(await c.req.json())
    s.situar(db, relogio(), numeroId.parse(c.req.param('id')), situacao)
    return c.json({ ok: true })
  })

  app.get('/api/duplicados', (c) => {
    const d = duplicados()
    const descartados = db.all<{ a_id: number; b_id: number; quando: string }>("SELECT d.* FROM descarte d JOIN contato a ON a.id = d.a_id JOIN contato b ON b.id = d.b_id WHERE a.situacao = 'ativo' AND b.situacao = 'ativo' ORDER BY d.quando DESC")
    return c.json({
      comparados: d.comparados, possiveis: d.possiveis, blocosPulados: d.blocosPulados,
      pares: d.abertos.map((p) => ({ ...p, a: resumo(d.ativos.get(p.a)!), b: resumo(d.ativos.get(p.b)!) })),
      descartados: descartados.map((x) => ({ quando: x.quando, a: resumo(d.ativos.get(x.a_id)!), b: resumo(d.ativos.get(x.b_id)!) })),
    })
  })
  app.get('/api/duplicados/:a/:b', (c) => {
    const { a, b } = dupla.parse(c.req.param())
    const [x, y] = [contato(db, a), contato(db, b)]
    if (a === b || x.situacao !== 'ativo' || y.situacao !== 'ativo') throw new ErroDeRegra('Um destes contatos não está mais ativo', 409)
    const lados = sugerir(x.ficha, y.ficha)
    return c.json({ a: semDocumento(x), b: semDocumento(y), ...pontuar(x.ficha, y.ficha), sugestao: Object.fromEntries(Object.entries(lados).map(([g, l]) => [g, l === 'a' ? a : b])) })
  })
  app.post('/api/duplicados/descartar', async (c) => { const { a, b } = dupla.parse(await c.req.json()); s.descartarPar(db, relogio(), a, b); return c.json({ ok: true }) })
  app.post('/api/duplicados/reabrir', async (c) => { const { a, b } = dupla.parse(await c.req.json()); s.reabrirPar(db, relogio(), a, b); return c.json({ ok: true }) })

  app.get('/api/mesclagens', (c) => c.json(db.all(`
    SELECT m.id, m.quando, m.desfeita_em desfeitaEm, m.expurgada_em expurgadaEm, m.vencedor_id vencedorId, v.nome vencedor, m.perdedor_id perdedorId, p.nome perdedor
    FROM mesclagem m JOIN contato v ON v.id = m.vencedor_id JOIN contato p ON p.id = m.perdedor_id ORDER BY m.id DESC LIMIT 200`)))
  app.post('/api/mesclagens', async (c) => {
    // Cada campo aponta o número do contato de onde vem o valor.
    const p = z.object({
      vencedorId: numeroId, perdedorId: numeroId, versoes: z.record(z.string(), z.number().int()),
      escolhas: z.object(Object.fromEntries((Object.keys(GRUPOS) as Grupo[]).map((g) => [g, numeroId])) as Record<Grupo, typeof numeroId>),
      fora: z.partialRecord(z.enum(NOMES_LISTA as [Lista, ...Lista[]]), z.array(z.string())).default({}),
    }).parse(await c.req.json())
    const escolhas = Object.fromEntries(Object.entries(p.escolhas).map(([g, id]) => {
      if (id !== p.vencedorId && id !== p.perdedorId) throw new ErroDeRegra('Valor escolhido de um contato que não está na mesclagem', 400)
      return [g, id === p.vencedorId ? 'a' : 'b']
    })) as Record<Grupo, Lado>
    return c.json({ id: s.mesclarContatos(db, relogio(), { ...p, escolhas }) }, 201)
  })
  app.post('/api/mesclagens/:id/desfazer', (c) => c.json(s.desfazerMesclagem(db, relogio(), numeroId.parse(c.req.param('id')))))

  app.post('/api/importacoes/previa', async (c) => {
    const { csv, mapa } = arquivoCsv.parse(await c.req.json())
    const l = s.lerArquivo(db, csv, mapa)
    return c.json({ ...l, linhas: l.linhas.map(({ ficha: _, ...x }) => x) })
  })
  app.post('/api/importacoes', async (c) => {
    const p = arquivoCsv.extend({ arquivo: z.string().trim().min(1).max(120), existentes: z.enum(['ignorar', 'completar']) }).parse(await c.req.json())
    return c.json(s.importar(db, relogio(), p), 201)
  })
  app.get('/api/importacoes', (c) => c.json(db.all('SELECT * FROM importacao ORDER BY id DESC LIMIT 20')))

  app.get('/api/exportar', (c) => {
    const { documentos, ...q } = c.req.query()
    const { onde, p } = filtrar(q, true)
    const lista = contatos(db, onde, ...p)
    const completo = documentos === 'completos'
    if (completo) db.tx(() => { for (const x of lista) if (x.ficha.tipo === 'PF' && x.ficha.documento) evento(db, x.id, relogio().toISOString(), 'CPF incluído em exportação') })
    return c.body(gerarCsv(planilha(lista.map((x) => x.ficha), completo)), 200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="contatos.csv"' })
  })

  // Pedido de titular parte de um dado que só ele teria: a busca é exata, para não virar mais uma lista de contatos.
  app.get('/api/titulares', (c) => {
    const q = z.string().trim().min(3, 'digite o CPF, o e-mail ou o telefone completo').parse(c.req.query('q'))
    const doc = analisarDocumento(q)
    const valores = [doc.ok ? limparDocumento(q) : '', q.toLowerCase(), normalizarTelefone(q) ?? ''].filter(Boolean)
    const ids = db.all<{ id: number }>("SELECT id FROM contato WHERE documento <> '' AND documento IN (SELECT value FROM json_each(?1)) UNION SELECT contato_id FROM meio WHERE valor IN (SELECT value FROM json_each(?1))", JSON.stringify(valores))
    const raizes = new Map(ids.map(({ id }) => { const r = s.raizDe(db, id); return [r.id, r] }))
    return c.json([...raizes.values()].filter((r) => r.ficha.tipo === 'PF').map((r) => ({ ...resumo(r), fichas: familia(db, r.id).length, impedimento: impedimento(r.ficha, relogio()) })))
  })
  const comProtocolo = z.object({ protocolo: z.string().trim().max(40).default('') })
  app.post('/api/titulares/:id/dados', async (c) => c.json(s.dadosDoTitular(db, relogio(), numeroId.parse(c.req.param('id')), comProtocolo.parse(await c.req.json()).protocolo)))
  app.post('/api/titulares/:id/anonimizar', async (c) => c.json({ fichas: s.anonimizarTitular(db, relogio(), numeroId.parse(c.req.param('id')), comProtocolo.parse(await c.req.json()).protocolo) }))
  app.get('/api/pedidos-titular', (c) => c.json(db.all('SELECT p.id, p.contato_id contatoId, c.nome, p.tipo, p.quando, p.protocolo FROM pedido_titular p JOIN contato c ON c.id = p.contato_id ORDER BY p.id DESC LIMIT 100')))

  return app
}
