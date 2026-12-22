import { describe, expect, test } from 'vitest'
import { chaveEmail, diferencas, emailValido, letraDe, montarFicha, normalizarTelefone } from '../src/core/contato.ts'
import { anonimizar, hojeEm, impedimento } from '../src/core/lgpd.ts'
import { endereco, ficha, meios } from './apoio.ts'

describe('telefone', () => {
  test.each([
    ['(11) 90000-0001', '11900000001'], ['+55 11 90000-0001', '11900000001'], ['5511900000001', '11900000001'], ['0055 11 90000 0001', '11900000001'], ['011900000001', '11900000001'],
    ['0 15 11 90000-0001', '11900000001'], ['0 15 11 3000-0001', '1130000001'], ['(11) 8000-0001', '11980000001'], ['(11) 3000-0001', '1130000001'], ['(55) 90000-0001', '55900000001'], ['(55) 3000-0001', '5530000001'],
    ['+351 210 000 001', '+351210000001'],
  ])('%s vira %s', (de, para) => expect(normalizarTelefone(de)).toBe(para))
  test.each(['90000-0001', '3000-0001', '(20) 90000-0001', '(11) 80000-00011', '(11) 80000-0001', '(11) 1000-0001', 'sem telefone', '', '+12'])('%s é recusado', (t) => expect(normalizarTelefone(t)).toBeNull())
})

test('e-mail', () => {
  expect(emailValido('ana.lima+loja@sub.example.com')).toBe(true)
  for (const e of ['ana', 'ana@', '@example.com', 'ana@example', 'ana@@example.com', 'ana@example..com', 'a b@example.com', 'ana@example.com,b@example.com']) expect(emailValido(e), e).toBe(false)
  expect(chaveEmail('Ana+Promo@Example.com')).toBe('ana@example.com')
})

describe('montar ficha', () => {
  const entrada = (e = {}) => ({ ...ficha(), ...e })
  test('normaliza, tira repetidos e o documento decide o tipo', () => {
    const r = montarFicha(entrada({ nome: '  Ana   Lima ', documento: '11.222.333/0001-81', emails: meios('ANA@example.com', 'ana@example.com', ''), telefones: meios('(11) 90000-0001', '+55 11 900000001'), etiquetas: ['Atacado', ' atacado', 'Ação', 'acao'] }))
    expect(r.erros).toEqual([])
    expect(r.ficha).toMatchObject({ tipo: 'PJ', nome: 'Ana Lima', documento: '11222333000181', emails: meios('ana@example.com'), telefones: meios('11900000001'), etiquetas: ['atacado', 'ação'] })
  })
  test('junta todos os erros', () => {
    const r = montarFicha(entrada({ nome: ' ', documento: '123', papeis: ['chefe'], emails: meios('x'), telefones: meios('1'), ie: '9', guardarAte: '2026-02-30', enderecos: [{ ...endereco('123'), uf: 'XX' }] }))
    expect(r.erros).toHaveLength(9)
  })
  test('endereço em branco some; pessoa não tem fantasia', () => {
    const r = montarFicha(entrada({ fantasia: 'Loja', enderecos: [{ ...endereco(''), logradouro: '', cidade: '' }] }))
    expect(r.ficha).toMatchObject({ enderecos: [], fantasia: '' })
  })
})

test('letra do fichário', () => expect(['Élcio', 'ana', '3M', ' '].map(letraDe)).toEqual(['E', 'A', '#', '#']))

test('diferenças não vazam CPF e não escondem a troca quando a máscara coincide', () => {
  const d = diferencas(ficha({ documento: '11144477735' }), ficha({ documento: '22244477700' }))
  expect(d).toEqual([{ campo: 'Documento', de: '***.444.777-**', para: '***.444.777-**' }])
  expect(diferencas(ficha(), ficha())).toEqual([])
  expect(diferencas(ficha(), ficha({ telefones: meios('11900000001') }))).toEqual([{ campo: 'Telefones', de: '', para: '(11) 90000-0001' }])
})

describe('titular', () => {
  const agora = new Date('2026-06-11T01:00:00Z')
  test('o dia é o de São Paulo', () => expect(hojeEm(agora)).toBe('2026-06-10'))
  test('guarda vale até o fim do dia marcado', () => {
    expect(impedimento(ficha({ guardarAte: '2026-06-10' }), agora)).toBe('Guarda obrigatória até 10/06/2026')
    expect(impedimento(ficha({ guardarAte: '2026-06-09' }), agora)).toBeNull()
    expect(impedimento(ficha({ tipo: 'PJ' }), agora)).toContain('pessoa física')
  })
  test('anonimizar só deixa papel e UF', () => {
    const f = anonimizar(ficha({ documento: '11144477735', emails: meios('ana@example.com'), telefones: meios('11900000001'), enderecos: [endereco('01000000')], observacao: 'Ana', etiquetas: ['ana'] }), 7)
    expect(JSON.stringify(f)).not.toMatch(/ana@|Ana|11144477735|01000000|Rua|São Paulo|11900000001/)
    expect(f.enderecos[0]!.uf).toBe('SP')
    expect(f.papeis).toEqual(['cliente'])
  })
})
