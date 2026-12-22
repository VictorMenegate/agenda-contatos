import { describe, expect, test } from 'vitest'
import { completar, desfazer, mesclar, sugerir, type Escolhas } from '../src/core/mesclar.ts'
import { endereco, ficha, meios } from './apoio.ts'

const tudo = (l: 'a' | 'b'): Escolhas => ({ nome: l, identidade: l, fantasia: l, inscricao: l, observacao: l })
const a = ficha({ nome: 'Ana Lima', documento: '11144477735', emails: meios('ana@example.com'), telefones: meios('11900000001'), etiquetas: ['atacado'], guardarAte: '2027-01-01' })
const b = ficha({ nome: 'Ana Maria Lima', emails: meios('ana+x@example.com', 'aml@example.com'), telefones: meios('11900000001'), etiquetas: ['Átacado', 'escola'], papeis: ['fornecedor'], enderecos: [endereco('01000000')], guardarAte: '2028-01-01', observacao: 'liga cedo' })

describe('mesclar', () => {
  test('sugestão: preenchido vence vazio e o nome mais longo vence', () => expect(sugerir(a, b)).toEqual({ nome: 'b', identidade: 'a', fantasia: 'a', inscricao: 'a', observacao: 'b' }))
  test('une listas sem repetir, com os itens de A na frente', () => {
    const r = mesclar(a, b, sugerir(a, b))
    expect(r).toMatchObject({ nome: 'Ana Maria Lima', documento: '11144477735', emails: meios('ana@example.com', 'aml@example.com'), telefones: meios('11900000001'), etiquetas: ['atacado', 'escola'], papeis: ['cliente', 'fornecedor'] })
    expect(r.enderecos).toHaveLength(1)
  })
  test('a guarda mais longa vale, seja qual for a escolha', () => {
    expect(mesclar(a, b, tudo('a')).guardarAte).toBe('2028-01-01')
    expect(mesclar(b, a, tudo('a')).guardarAte).toBe('2028-01-01')
  })
  test('item descartado não entra, venha de que lado vier', () => expect(mesclar(a, b, tudo('a'), { emails: ['ana@example.com'], papeis: ['cliente'] })).toMatchObject({ emails: meios('aml@example.com'), papeis: ['fornecedor'] }))
  test('tipo segue o documento e pessoa perde a fantasia', () => {
    const pj = ficha({ tipo: 'PJ', nome: 'Loja', fantasia: 'Loja', documento: '11222333000181' })
    expect(mesclar(a, pj, { ...tudo('a'), identidade: 'b', fantasia: 'b' })).toMatchObject({ tipo: 'PJ', documento: '11222333000181', fantasia: 'Loja' })
    expect(mesclar(a, pj, { ...tudo('a'), fantasia: 'b' })).toMatchObject({ tipo: 'PF', fantasia: '' })
  })
  test('rótulo que só B tem é aproveitado, e desfazer o tira', () => {
    const comRotulo = { ...b, telefones: [{ valor: '11900000001', rotulo: 'trabalho' }] }
    const r = mesclar(a, comRotulo, tudo('a'))
    expect(r.telefones).toEqual([{ valor: '11900000001', rotulo: 'trabalho' }])
    expect(desfazer(a, r, r)).toEqual({ ficha: a, mantidos: [] })
  })
  test('não altera as fichas de origem', () => {
    const [ca, cb] = [structuredClone(a), structuredClone(b)]
    mesclar(a, b, tudo('b')).emails[0]!.valor = 'mexido'
    expect([a, b]).toEqual([ca, cb])
  })
  test('completar não troca nada que já existe', () => {
    const r = completar(a, b)
    expect(r).toMatchObject({ nome: 'Ana Lima', observacao: 'liga cedo' })
    expect(r.enderecos).toHaveLength(1)
  })
})

describe('desfazer', () => {
  const depois = mesclar(a, b, sugerir(a, b))
  test('sem edição no meio, volta exatamente', () => expect(desfazer(a, depois, depois)).toEqual({ ficha: a, mantidos: [] }))
  test('preserva o que foi editado depois', () => {
    const atual = { ...structuredClone(depois), nome: 'Ana M. Lima', telefones: meios('11900000001', '11900000009'), emails: meios('aml@example.com') }
    const r = desfazer(a, depois, atual)
    expect(r.ficha).toMatchObject({ nome: 'Ana M. Lima', telefones: meios('11900000001', '11900000009'), emails: [], etiquetas: ['atacado'], observacao: '' })
    expect(r.mantidos).toEqual(['nome', 'emails', 'telefones'])
  })
  test('rótulo trocado depois continua trocado', () => {
    const atual = structuredClone(depois)
    atual.telefones[0]!.rotulo = 'casa'
    expect(desfazer(a, depois, atual).ficha.telefones).toEqual([{ valor: '11900000001', rotulo: 'casa' }])
  })
  test('item que a mesclagem descartou volta', () => {
    const sem = mesclar(a, b, tudo('a'), { emails: ['ana@example.com'] })
    expect(desfazer(a, sem, sem)).toEqual({ ficha: a, mantidos: [] })
  })
})
