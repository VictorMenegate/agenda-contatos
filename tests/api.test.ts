import { beforeEach, describe, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { abrirNode } from '../src/server/db-node.ts'
import type { Db } from '../src/server/db.ts'
import { criarTabelas, semear } from '../src/server/schema.ts'

let db: Db
let app: ReturnType<typeof createApp>
let agora: Date
beforeEach(() => { db = abrirNode(); criarTabelas(db); agora = new Date('2026-06-10T15:00:00Z'); app = createApp(db, () => agora) })

async function chamar(metodo: string, url: string, corpo?: unknown) {
  const r = await app.request(url, { method: metodo, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo), headers: { 'content-type': 'application/json' } }) })
  const t = await r.text()
  return { status: r.status, texto: t, d: (r.headers.get('content-type')?.includes('json') ? JSON.parse(t) : null) as any }
}
const get = (u: string) => chamar('GET', u)
const post = (u: string, c: unknown = {}) => chamar('POST', u, c)
const pessoa = (e = {}) => ({ tipo: 'PF', nome: 'Ana Lima', papeis: ['cliente'], ...e })
const novo = async (e = {}) => (await post('/api/contatos', pessoa(e))).d.id as number
const email = (...v: string[]) => ({ emails: v.map((valor) => ({ valor })) })
const juntar = (v: number, p: number, e: Record<string, unknown> = {}) => post('/api/mesclagens', { vencedorId: v, perdedorId: p, versoes: { [v]: 1, [p]: 1 }, escolhas: { nome: v, identidade: v, fantasia: v, inscricao: v, observacao: v }, ...e })

describe('contatos', () => {
  test('cria, mascara o CPF e registra quando é revelado', async () => {
    const id = await novo({ documento: '111.444.777-35' })
    const c = await get(`/api/contatos/${id}`)
    expect(c.d.ficha.documento).toBe('***.444.777-**')
    expect(c.texto).not.toContain('11144477735')
    expect((await get('/api/contatos')).texto).not.toContain('11144477735')
    expect((await post(`/api/contatos/${id}/documento`)).d.documento).toBe('11144477735')
    expect((await get(`/api/contatos/${id}`)).d.historico[0].texto).toBe('CPF revelado na tela')
  })
  test('entrada ruim', async () => {
    expect((await post('/api/contatos', { nome: 'x' })).status).toBe(400)
    expect((await post('/api/contatos', pessoa({ documento: '111.444.777-00' }))).d.erro).toContain('dígito verificador')
    expect((await app.request('/api/contatos', { method: 'POST', body: '{' })).status).toBe(400)
    expect((await get('/api/contatos/99')).status).toBe(404)
    expect((await get('/api/contatos/abc')).status).toBe(400)
    expect(db.get<{ n: number }>('SELECT count(*) n FROM contato')!.n).toBe(0)
  })
  test('documento repetido dá conflito, no cadastro e na edição', async () => {
    await novo({ documento: '11144477735' })
    expect(await post('/api/contatos', pessoa({ documento: '111.444.777-35' }))).toMatchObject({ status: 409 })
    const outro = await novo({ nome: 'Bia' })
    expect((await chamar('PUT', `/api/contatos/${outro}`, { ...pessoa({ nome: 'Bia', documento: '11144477735' }), versao: 1 })).status).toBe(409)
  })
  test('editar sem mandar documento o preserva; versão velha é recusada', async () => {
    const id = await novo({ documento: '11144477735' })
    expect((await chamar('PUT', `/api/contatos/${id}`, { ...pessoa({ nome: 'Ana Souza' }), versao: 1 })).status).toBe(200)
    expect((await chamar('PUT', `/api/contatos/${id}`, { ...pessoa({ nome: 'Ana Costa' }), versao: 1 })).status).toBe(409)
    const c = (await get(`/api/contatos/${id}`)).d
    expect(c.ficha).toMatchObject({ nome: 'Ana Souza', documento: '***.444.777-**' })
    expect(c.historico[0]).toMatchObject({ texto: 'Editado', mudancas: [{ campo: 'Nome', de: 'Ana Lima', para: 'Ana Souza' }] })
  })
  test('busca sem acento e por telefone pontuado, filtra e conta as letras', async () => {
    await novo({ nome: 'Élcio Brandão', telefones: [{ valor: '(11) 90000-0001' }], etiquetas: ['vip'] })
    await novo({ nome: 'Bia', papeis: ['fornecedor'] })
    expect((await get('/api/contatos?q=elcio%20brandao')).d.total).toBe(1)
    expect((await get(`/api/contatos?q=${encodeURIComponent('90000-0001')}`)).d.total).toBe(1)
    expect((await get('/api/contatos?q=%25')).d.total).toBe(0)
    expect((await get('/api/contatos?papel=fornecedor')).d.contatos[0].nome).toBe('Bia')
    expect((await get('/api/contatos?etiqueta=vip&letra=E')).d).toMatchObject({ total: 1, letras: [{ letra: 'E', n: 1 }] })
    expect((await get('/api/contatos?letra=B')).d).toMatchObject({ total: 1, letras: [{ letra: 'B' }, { letra: 'E' }] })
    expect((await get('/api/contatos?papel=chefe')).status).toBe(400)
  })
  test('arquivar tira da lista e dos duplicados', async () => {
    const [a] = [await novo(), await novo()]
    expect((await get('/api/duplicados')).d.pares).toHaveLength(1)
    await post(`/api/contatos/${a}/situacao`, { situacao: 'arquivado' })
    expect((await get('/api/contatos')).d.total).toBe(1)
    expect((await get('/api/contatos?situacao=arquivado')).d.total).toBe(1)
    expect((await get('/api/duplicados')).d.pares).toHaveLength(0)
  })
})

describe('duplicados e mesclagem', () => {
  test('descartar e reabrir um par', async () => {
    const [a, b] = [await novo(), await novo()]
    await post('/api/duplicados/descartar', { a: b, b: a })
    expect((await get('/api/duplicados')).d).toMatchObject({ pares: [], descartados: [{ a: { id: a }, b: { id: b } }] })
    expect((await get(`/api/contatos/${a}`)).d.parecidos).toEqual([])
    await post('/api/duplicados/reabrir', { a, b })
    expect((await get('/api/duplicados')).d.pares).toHaveLength(1)
    expect((await post('/api/duplicados/reabrir', { a, b })).status).toBe(404)
  })
  test('mescla, junta o histórico e desfaz preservando a edição do meio', async () => {
    const a = await novo({ documento: '11144477735', ...email('a@example.com') })
    const b = await novo({ nome: 'Ana M. Lima', ...email('b@example.com'), etiquetas: ['vip'] })
    const m = await juntar(a, b, { escolhas: { nome: b, identidade: a, fantasia: a, inscricao: a, observacao: a } })
    expect(m.status).toBe(201)
    let c = (await get(`/api/contatos/${a}`)).d
    expect(c.ficha).toMatchObject({ nome: 'Ana M. Lima', etiquetas: ['vip'] })
    expect(c.historico.filter((h: { texto: string }) => h.texto === 'Cadastrado')).toHaveLength(2)
    expect((await get(`/api/contatos/${b}`)).d).toMatchObject({ situacao: 'mesclado', mescladoEm: a })
    expect((await chamar('PUT', `/api/contatos/${b}`, { ...pessoa(), versao: 2 })).status).toBe(409)

    await chamar('PUT', `/api/contatos/${a}`, { ...pessoa({ nome: 'Ana M. Lima', observacao: 'nova' }), etiquetas: ['vip'], ...email('a@example.com', 'b@example.com'), versao: c.versao })
    expect((await post(`/api/mesclagens/${m.d.id}/desfazer`)).d.mantidos).toEqual(['observacao'])
    c = (await get(`/api/contatos/${a}`)).d
    expect(c.ficha).toMatchObject({ nome: 'Ana Lima', observacao: 'nova', etiquetas: [], emails: [{ valor: 'a@example.com' }] })
    expect((await get(`/api/contatos/${b}`)).d).toMatchObject({ situacao: 'ativo', ficha: { nome: 'Ana M. Lima' } })
    expect((await post(`/api/mesclagens/${m.d.id}/desfazer`)).status).toBe(409)
  })
  test('em cadeia, só se desfaz da última para a primeira', async () => {
    const [a, b, c] = [await novo(), await novo(), await novo()]
    const m1 = (await juntar(a, b)).d.id
    const m2 = (await juntar(c, a, { versoes: { [c]: 1, [a]: 2 } })).d.id
    expect((await post(`/api/mesclagens/${m1}/desfazer`)).d.erro).toContain(`nº ${c}`)
    expect((await get(`/api/contatos/${c}`)).d.absorvidos).toEqual([a, b])
    expect((await post(`/api/mesclagens/${m2}/desfazer`)).status).toBe(200)
    expect((await post(`/api/mesclagens/${m1}/desfazer`)).status).toBe(200)
  })
  test('duas no mesmo contato: a mais antiga espera', async () => {
    const [a, b, c] = [await novo(), await novo(), await novo()]
    const m1 = (await juntar(a, b)).d.id
    await juntar(a, c, { versoes: { [a]: 2, [c]: 1 } })
    expect((await post(`/api/mesclagens/${m1}/desfazer`)).d.erro).toContain('mais recente')
  })
  test('recusa versão velha, par consigo mesmo, valor de fora e nenhum papel, sem gravar nada', async () => {
    const [a, b, c] = [await novo(), await novo(), await novo()]
    expect((await juntar(a, b, { versoes: { [a]: 1, [b]: 9 } })).status).toBe(409)
    expect((await juntar(a, a)).status).toBe(422)
    expect((await juntar(a, b, { escolhas: { nome: c, identidade: a, fantasia: a, inscricao: a, observacao: a } })).status).toBe(400)
    expect((await juntar(a, b, { fora: { papeis: ['cliente'] } })).status).toBe(422)
    expect((await get('/api/mesclagens')).d).toEqual([])
  })
})

describe('CSV', () => {
  const csv = 'nome;cpf;email\nAna;111.444.777-35;novo@example.com\nBia;123.456.789-09;\nCaio;000;'
  test('prévia não grava; importar completa quem existe e registra', async () => {
    const a = await novo({ documento: '11144477735', ...email('a@example.com') })
    const p = (await post('/api/importacoes/previa', { csv })).d
    expect(p.linhas.map((l: { situacao: string }) => l.situacao)).toEqual(['existe', 'novo', 'erro'])
    expect((await get('/api/contatos')).d.total).toBe(1)
    const r = await post('/api/importacoes', { csv, arquivo: 'x.csv', existentes: 'completar' })
    expect(r.d).toEqual({ criados: 1, completados: 1, ignorados: 0, erros: 1 })
    expect((await get(`/api/contatos/${a}`)).d.ficha).toMatchObject({ nome: 'Ana Lima', emails: [{ valor: 'a@example.com' }, { valor: 'novo@example.com' }] })
    expect((await post('/api/importacoes', { csv, arquivo: 'x.csv', existentes: 'completar' })).d).toEqual({ criados: 0, completados: 0, ignorados: 2, erros: 1 })
    expect((await get('/api/importacoes')).d).toHaveLength(2)
  })
  test('arquivo vazio e mapa com campo repetido', async () => {
    expect((await post('/api/importacoes/previa', { csv: 'nome;cpf' })).status).toBe(422)
    expect((await post('/api/importacoes/previa', { csv, mapa: ['nome', 'nome', null] })).d.erro).toContain('mesmo campo')
    expect((await post('/api/importacoes/previa', { csv, mapa: ['cor'] })).status).toBe(400)
  })
  test('exporta mascarado por padrão e registra quando sai completo', async () => {
    const a = await novo({ nome: '=1+1', documento: '11144477735' })
    const m = (await get('/api/exportar')).texto
    expect(m).toContain("'=1+1")
    expect(m).toContain('***.444.777-**')
    expect((await get('/api/exportar?documentos=completos')).texto).toContain('111.444.777-35')
    expect((await get(`/api/contatos/${a}`)).d.historico[0].texto).toBe('CPF incluído em exportação')
  })
})

describe('titular', () => {
  test('acha só por dado exato, inclusive de ficha mesclada', async () => {
    const a = await novo({ documento: '11144477735' })
    const b = await novo(email('velho@example.com'))
    await juntar(a, b, { fora: { emails: ['velho@example.com'] } })
    expect((await get('/api/titulares?q=Ana%20Lima')).d).toEqual([])
    expect((await get('/api/titulares?q=velho@example.com')).d).toMatchObject([{ id: a, fichas: 2 }])
    expect((await get('/api/titulares?q=111.444.777-35')).d).toMatchObject([{ id: a }])
    expect((await get('/api/titulares?q=ab')).status).toBe(400)
    const dados = (await post(`/api/titulares/${b}/dados`, { protocolo: 'P1' })).d
    expect(dados).toMatchObject({ contato: { numero: a, documento: '11144477735' }, fichasMescladas: [{ numero: b, emails: [{ valor: 'velho@example.com' }] }] })
    expect((await get('/api/pedidos-titular')).d).toMatchObject([{ contatoId: a, tipo: 'exportação', protocolo: 'P1' }])
  })
  test('anonimizar apaga também fichas mescladas, histórico e retratos', async () => {
    const a = await novo({ nome: 'Quitéria Zimbro', documento: '11144477735' })
    const b = await novo({ nome: 'Quitéria Z.', ...email('zimbro@example.com') })
    const c = await novo({ nome: 'Recebedor' })
    // A passa por C e é devolvido: o histórico de C também viu os dados.
    const m0 = (await juntar(c, a, { escolhas: { nome: a, identidade: a, fantasia: c, inscricao: c, observacao: c } })).d.id
    await post(`/api/mesclagens/${m0}/desfazer`)
    const m = (await juntar(a, b, { versoes: { [a]: 3, [b]: 1 } })).d.id
    expect((await post(`/api/titulares/${a}/anonimizar`)).d).toEqual({ fichas: 2 })
    const tudo = db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").map((t) => JSON.stringify(db.all(`SELECT * FROM ${t.name}`))).join()
    expect(tudo).not.toMatch(/Zimbro|quiteria|Quitéria|11144477735|444\.777/i)
    expect((await post(`/api/mesclagens/${m}/desfazer`)).d.erro).toContain('titular')
    expect((await get(`/api/contatos/${b}`)).d.situacao).toBe('anonimizado')
    expect((await post(`/api/titulares/${a}/anonimizar`)).status).toBe(409)
    expect((await post(`/api/titulares/${a}/dados`)).status).toBe(409)
    expect((await get(`/api/contatos/${c}`)).d.ficha.nome).toBe('Recebedor')
  })
  test('guarda obrigatória segura até vencer', async () => {
    const a = await novo({ guardarAte: '2026-12-31' })
    expect(await post(`/api/titulares/${a}/anonimizar`)).toMatchObject({ status: 409, d: { erro: 'Guarda obrigatória até 31/12/2026' } })
    agora = new Date('2027-01-01T12:00:00Z')
    expect((await post(`/api/titulares/${a}/anonimizar`)).status).toBe(200)
  })
  test('empresa não é titular', async () => {
    const a = await novo({ tipo: 'PJ', nome: 'Loja', documento: '11222333000181' })
    expect((await post(`/api/titulares/${a}/anonimizar`)).status).toBe(409)
    expect((await get('/api/titulares?q=11.222.333/0001-81')).d).toEqual([])
  })
})

test('a semente entra uma vez, com duplicados, mesclagem e pedidos', async () => {
  semear(db, agora)
  semear(db, agora)
  const r = (await get('/api/resumo')).d
  expect(r.contatos).toBeGreaterThan(60)
  expect(r.duplicados).toBeGreaterThanOrEqual(7)
  const d = (await get('/api/duplicados')).d
  expect(d.pares[0]).toMatchObject({ a: { id: 1 }, b: { id: 2 }, nivel: 'alta' })
  expect(d.descartados).toHaveLength(1)
  expect((await get('/api/mesclagens')).d).toHaveLength(1)
  expect((await get('/api/pedidos-titular')).d).toHaveLength(2)
  expect((await get('/api/rota-que-nao-existe')).status).toBe(404)
})
