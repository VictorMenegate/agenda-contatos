import { describe, expect, test } from 'vitest'
import { decodificar, desprotegerCelula, detectarSeparador, gerarCsv, lerCsv, protegerCelula } from '../src/core/csv.ts'
import { lerImportacao, mapearColunas, planilha } from '../src/core/importar.ts'
import { endereco, ficha, meios } from './apoio.ts'

const ninguem = () => undefined

describe('leitura do CSV', () => {
  test('aspas, separador e quebra dentro do campo, linha em branco e BOM', () => {
    const l = lerCsv('\uFEFFnome;obs\r\n"Lima; Ana";"disse ""oi""\ne saiu"\r\n\r\nBia;x', ';')
    expect(l).toEqual([{ n: 1, campos: ['nome', 'obs'] }, { n: 2, campos: ['Lima; Ana', 'disse "oi"\ne saiu'] }, { n: 5, campos: ['Bia', 'x'] }])
  })
  test('campo vazio no fim é mantido', () => expect(lerCsv('a;b;\n1;;', ';')).toEqual([{ n: 1, campos: ['a', 'b', ''] }, { n: 2, campos: ['1', '', ''] }]))
  test.each([['a;b\n"1,5";"2,5"', ';'], ['a,b,c\n1,"x;y",3', ','], ['a\tb\n1\t2', '\t'], ['a|b\n1|2', '|'], ['nome;endereco\nAna;Rua A, 1, fundos\nBia;Rua B', ';'], ['so uma coluna', ';']])('separador de %j', (t, s) => expect(detectarSeparador(t)).toBe(s))
  test('Windows-1252 e UTF-8', () => {
    expect(decodificar(new Uint8Array([74, 111, 227, 111]))).toBe('João')
    expect(decodificar(new TextEncoder().encode('João'))).toBe('João')
  })
})

describe('injeção de fórmula', () => {
  test.each(['=1+1', '+5511', '-2', '@SUM(A1)', '\t=1', '\r=1', "'=1"])('%j é neutralizada e volta igual', (v) => {
    expect(protegerCelula(v).startsWith("'")).toBe(true)
    expect(desprotegerCelula(protegerCelula(v))).toBe(v)
  })
  test('texto comum não muda', () => expect(['Ana', "D'Ávila", 'a=b', ''].map(protegerCelula)).toEqual(['Ana', "D'Ávila", 'a=b', '']))
  test('protege também dentro de aspas', () => expect(gerarCsv([['=HYPERLINK("x";"y")']])).toBe('\uFEFF"\'=HYPERLINK(""x"";""y"")"\r\n'))
})

describe('importação', () => {
  test('reconhece cabeçalhos comuns; campo único não se repete, telefone sim', () => {
    expect(mapearColunas(['Razão Social', 'CPF/CNPJ', 'E-mail', 'Celular', 'Fone', 'Município', 'Nome', 'Cor'])).toEqual(['nome', 'documento', 'email', 'telefone', 'telefone', 'cidade', null, null])
  })
  test('classifica cada linha e guarda o número dela', () => {
    const csv = 'nome;cpf\nAna;111.444.777-35\nAna de novo;11144477735\nBia;123.456.789-09\nCai;123\n;111.444.777-35\nDri;'
    const r = lerImportacao(csv, (d) => (d === '12345678909' ? 9 : undefined))
    expect(r.linhas.map((l) => [l.n, l.situacao])).toEqual([[2, 'novo'], [3, 'repetida'], [4, 'existe'], [5, 'erro'], [6, 'erro'], [7, 'novo']])
    expect(r.linhas[2]!.contatoId).toBe(9)
    expect(r.linhas[1]!.avisos[0]).toContain('linha 2')
    expect(r.linhas[5]!.avisos).toEqual(['Sem documento'])
  })
  test('recupera zero à esquerda só quando o dígito confirma', () => {
    const r = lerImportacao('nome;doc;cep;rua\nAna;1234567890;1000120;Rua A\nBia;1234567891;;', ninguem)
    expect(r.linhas[0]!.ficha.documento).toBe('01234567890')
    expect(r.linhas[0]!.ficha.enderecos[0]!.cep).toBe('01000120')
    expect(r.linhas[1]!.situacao).toBe('erro')
  })
  test('notação científica da planilha é erro claro', () => expect(lerImportacao('nome;cnpj\nLoja;1,12223E+13', ninguem).linhas[0]!.erros).toEqual(['A planilha trocou o documento por notação científica']))
  test('colunas a mais denunciam aspas faltando', () => expect(lerImportacao('nome,cpf\nLima, Ana,111.444.777-35', ninguem).linhas[0]!.erros.join()).toContain('3 colunas'))
  test('mapa dado pela pessoa vale mais que o automático', () => {
    const r = lerImportacao('nome;x\nerrado;Ana Lima', ninguem, [null, 'nome'])
    expect(r.linhas[0]!.ficha.nome).toBe('Ana Lima')
  })
  test('papéis, etiquetas e vários e-mails na mesma célula', () => {
    const f = lerImportacao('nome;papel;tags;email\nLoja Ltda;"Fornecedora, chefe";"a, b";"x@example.com, y@example.com"', ninguem).linhas[0]!
    expect(f.ficha).toMatchObject({ tipo: 'PJ', papeis: ['fornecedor'], etiquetas: ['a', 'b'] })
    expect(f.ficha.emails).toHaveLength(2)
    expect(f.avisos).toContain('Papel desconhecido ignorado')
  })
  test('exportar e importar devolve a mesma ficha', () => {
    const f = ficha({ tipo: 'PJ', nome: '=Loja; "A"', fantasia: '@loja', documento: '12ABC34501DE35', ie: '110042490114', ieUf: 'SP', emails: meios('a@example.com', 'b@example.com'), telefones: meios('11900000001', '+351210000001'), papeis: ['cliente', 'fornecedor'], etiquetas: ['x', 'y'], observacao: '-linha 1\nlinha 2', enderecos: [endereco('01000120', '10')] })
    const r = lerImportacao(gerarCsv(planilha([f], true)), ninguem)
    expect(r.linhas[0]!.erros).toEqual([])
    expect(r.linhas[0]!.ficha).toEqual(f)
  })
  test('exportação mascarada não leva CPF', () => expect(gerarCsv(planilha([ficha({ documento: '11144477735' })], false))).not.toContain('111.444'))
})
