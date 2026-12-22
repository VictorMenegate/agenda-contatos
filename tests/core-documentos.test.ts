import { describe, expect, test } from 'vitest'
import { analisarDocumento, formatarDocumento, mascararDocumento, mesmaRaiz, verificadoresCnpj } from '../src/core/documento.ts'
import { analisarInscricao } from '../src/core/inscricao.ts'

describe('CPF e CNPJ', () => {
  test('CPF com e sem pontuação', () => {
    expect(analisarDocumento('111.444.777-35')).toEqual({ ok: true, tipo: 'PF', valor: '11144477735' })
    expect(analisarDocumento('11144477735').ok).toBe(true)
    expect(analisarDocumento('123.456.789-09').ok).toBe(true)
  })
  test.each(['111.444.777-36', '111.444.777-53', '111.111.111-11', '000.000.000-00', '1114447773', '', '1114447773A'])('CPF recusado: %s', (d) => expect(analisarDocumento(d).ok).toBe(false))
  test('qualquer dígito trocado derruba o CPF', () => {
    const certo = '11144477735'
    for (let i = 0; i < 11; i++) for (let d = 0; d < 10; d++) {
      const v = certo.slice(0, i) + d + certo.slice(i + 1)
      if (v !== certo) expect(analisarDocumento(v).ok, v).toBe(false)
    }
  })
  test('CNPJ numérico', () => {
    expect(analisarDocumento('11.222.333/0001-81')).toEqual({ ok: true, tipo: 'PJ', valor: '11222333000181' })
    expect(analisarDocumento('11.222.333/0001-80').ok).toBe(false)
    expect(analisarDocumento('00.000.000/0000-00').ok).toBe(false)
  })
  test('CNPJ alfanumérico: exemplo publicado pela Receita, em maiúscula ou minúscula', () => {
    expect(verificadoresCnpj('12ABC34501DE')).toBe('35')
    expect(analisarDocumento('12.abc.345/01de-35')).toEqual({ ok: true, tipo: 'PJ', valor: '12ABC34501DE35' })
    expect(analisarDocumento('12.ABD.345/01DE-35').ok).toBe(false)
  })
  test('dígito verificador do CNPJ nunca é letra', () => expect(analisarDocumento('12ABC34501DE3A')).toMatchObject({ ok: false, motivo: expect.stringContaining('sempre números') }))
  test('máscara esconde só CPF', () => {
    expect(mascararDocumento('11144477735')).toBe('***.444.777-**')
    expect(mascararDocumento('12ABC34501DE35')).toBe('12.ABC.345/01DE-35')
    expect(mascararDocumento('')).toBe('')
    expect(mascararDocumento(mascararDocumento('11144477735'))).toBe('***.444.777-**')
    expect(formatarDocumento('11144477735')).toBe('111.444.777-35')
  })
  test('matriz e filial', () => {
    expect(mesmaRaiz('11222333000181', '11222333000262')).toBe(true)
    expect(mesmaRaiz('11144477735', '11144477735')).toBe(false)
  })
})

describe('inscrição estadual', () => {
  test.each([['110.042.490.114', 'SP'], ['123.45678-50', 'PR'], ['224/3658792', 'RS'], ['251.040.852', 'SC']])('%s de %s confere o dígito', (ie, uf) => {
    expect(analisarInscricao(ie, uf)).toMatchObject({ ok: true, conferida: true })
    const trocada = ie.replace(/\d$/, (d) => String((Number(d) + 1) % 10))
    expect(analisarInscricao(trocada, uf).ok).toBe(false)
  })
  test('isento dispensa UF; número não', () => {
    expect(analisarInscricao(' isento ', '')).toMatchObject({ ok: true, valor: 'ISENTO' })
    expect(analisarInscricao('110042490114', '').ok).toBe(false)
  })
  test('estado sem regra de dígito só confere o formato', () => {
    expect(analisarInscricao('062.307.904/0081', 'MG')).toMatchObject({ ok: true, conferida: false })
    expect(analisarInscricao('123', 'MG').ok).toBe(false)
    expect(analisarInscricao('12A45678', 'MG').ok).toBe(false)
  })
  test('tamanho errado', () => expect(analisarInscricao('12345', 'SP')).toMatchObject({ motivo: expect.stringContaining('12 números') }))
})
