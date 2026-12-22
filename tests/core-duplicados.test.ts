import { describe, expect, test } from 'vitest'
import { chavesDeBloco, detectar, pontuar, type Registro } from '../src/core/duplicados.ts'
import { jaro, jaroWinkler, palavras, semelhancaDeNome, som } from '../src/core/semelhanca.ts'
import { endereco, ficha, meios } from './apoio.ts'

describe('semelhança', () => {
  test('Jaro e Jaro-Winkler nos exemplos clássicos', () => {
    expect(jaro('martha', 'marhta')).toBeCloseTo(0.9444, 4)
    expect(jaroWinkler('martha', 'marhta')).toBeCloseTo(0.9611, 4)
    expect(jaroWinkler('dwayne', 'duane')).toBeCloseTo(0.84, 4)
    expect(jaroWinkler('dixon', 'dicksonx')).toBeCloseTo(0.8133, 4)
    expect([jaro('', ''), jaro('a', ''), jaro('ab', 'cd'), jaro('a', 'a')]).toEqual([1, 0, 0, 1])
  })
  test('nome: ordem, acento, sufixo de empresa, junção e nome do meio', () => {
    expect(semelhancaDeNome('José da Silva', 'SILVA, Jose')).toBe(1)
    expect(semelhancaDeNome('Papel Aurora Ltda', 'Papel Aurora S.A.')).toBe(1)
    expect(semelhancaDeNome('Casa Verde', 'Casaverde')).toBe(1)
    expect(semelhancaDeNome('João Silva', 'João Pereira Silva')).toBeGreaterThan(0.8)
    expect(semelhancaDeNome('Marina A. Prado', 'Marina Albuquerque Prado')).toBeGreaterThan(0.94)
  })
  test('nomes que só dividem um pedaço ficam longe', () => {
    expect(semelhancaDeNome('João Silva', 'Maria Silva')).toBeLessThan(0.8)
    expect(semelhancaDeNome('João', 'João Pereira Silva')).toBeLessThan(0.8)
    expect(semelhancaDeNome('', 'Ana')).toBe(0)
  })
  test('é simétrica', () => {
    const n = ['Ana Lima', 'A. Lima', 'Lima e Lima', 'Ana Ana', 'Anna de Lima Souza']
    for (const a of n) for (const b of n) expect(semelhancaDeNome(a, b)).toBeCloseTo(semelhancaDeNome(b, a), 10)
  })
  test('som em português', () => {
    for (const [a, b] of [['souza', 'sousa'], ['thiago', 'tiago'], ['katia', 'catia'], ['philippe', 'filipe'], ['helena', 'elena']] as const) expect(som(a)).toBe(som(b))
  })
  test('nome feito só de partículas não vira vazio', () => expect(palavras('Da Cia')).toEqual(['da', 'cia']))
})

describe('pontuação', () => {
  test('documento igual aparece mesmo com nome diferente', () => expect(pontuar(ficha({ documento: '11144477735' }), ficha({ nome: 'Outra Pessoa', documento: '11144477735' }))).toMatchObject({ pontos: 45, nivel: 'baixa' }))
  test('documentos diferentes do mesmo tipo vetam, mesmo com o resto igual', () => {
    const igual = { emails: meios('a@example.com'), telefones: meios('11900000001'), enderecos: [endereco('01000000')] }
    expect(pontuar(ficha({ ...igual, documento: '11144477735' }), ficha({ ...igual, documento: '12345678909' }))).toMatchObject({ pontos: 0, nivel: null })
    const filial = pontuar(ficha({ tipo: 'PJ', documento: '11222333000181' }), ficha({ tipo: 'PJ', documento: '11222333000262' }))
    expect(filial.sinais[0]!.detalhe).toBe('Matriz e filial')
  })
  test('e-mail e telefone da família não bastam', () => {
    const c = { emails: meios('casa@example.com'), telefones: meios('11900000001') }
    expect(pontuar(ficha({ nome: 'Bruno Teixeira', ...c }), ficha({ nome: 'Carla Rocha', ...c })).nivel).toBeNull()
  })
  test('nome igual sozinho é só suspeita; com contato, sobe', () => {
    expect(pontuar(ficha(), ficha()).nivel).toBe('baixa')
    expect(pontuar(ficha({ emails: meios('ana@example.com') }), ficha({ emails: meios('ana+x@example.com') }))).toMatchObject({ pontos: 75, nivel: 'média' })
  })
  test('nome de um pode ser a fantasia do outro', () => expect(pontuar(ficha({ tipo: 'PJ', nome: 'XPTO Comércio', fantasia: 'Página Virada' }), ficha({ nome: 'Pagina Virada' })).pontos).toBe(45))
  test('fica entre 0 e 100', () => {
    const c = ficha({ documento: '11144477735', emails: meios('a@example.com'), telefones: meios('11900000001') })
    expect(pontuar(c, c).pontos).toBe(100)
  })
})

describe('blocagem', () => {
  function base(n: number): Registro[] {
    let x = 7
    const r = (k: number) => { x = (x * 48271) % 2147483647; return x % k }
    const silabas = 'ba ce di fo gu ja le mi no pu ra se ti vo zu ca lo'.split(' ')
    const palavra = () => { const p = silabas[r(17)]! + silabas[r(17)]! + silabas[r(17)]!; return p }
    const l: Registro[] = []
    for (let i = 0; i < n; i++) l.push({ id: i + 1, ficha: ficha({ nome: `${palavra()} ${palavra()}`, emails: meios(`c${i}@example.com`), telefones: meios(`119${String(i).padStart(8, '0')}`) }) })
    // Um em cada dez ganha uma cópia estragada.
    for (let i = 0; i < n; i += 10) {
      const o = l[i]!.ficha
      const troca = o.nome.slice(0, 2) + o.nome[3] + o.nome[2] + o.nome.slice(4)
      l.push({ id: l.length + 1, ficha: ficha({ nome: troca, ...(i % 20 ? { emails: o.emails } : { telefones: o.telefones }) }) })
    }
    return l
  }
  test('acha os mesmos pares da comparação de todos com todos, comparando uma fração', () => {
    const l = base(600)
    const r = detectar(l)
    const chave = (p: { a: number; b: number }) => `${p.a}-${p.b}`
    const todos: string[] = []
    l.forEach((a, i) => l.slice(i + 1).forEach((b) => { if (pontuar(a.ficha, b.ficha).nivel) todos.push(`${a.id}-${b.id}`) }))
    expect(todos.length).toBeGreaterThanOrEqual(60)
    expect(r.pares.map(chave).sort()).toEqual(todos.sort())
    expect(r.comparados).toBeLessThan(r.possiveis / 20)
  })
  test('bloco enorme é pulado, mas quem está nele se acha por outra chave', () => {
    const l = Array.from({ length: 80 }, (_, i): Registro => ({ id: i + 1, ficha: ficha({ nome: `N${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}x Silva`, emails: meios(i < 2 ? 'mesmo@example.com' : `${i}@example.com`) }) }))
    l[1]!.ficha.nome = l[0]!.ficha.nome
    const r = detectar(l)
    expect(r.blocosPulados).toBe(1)
    expect(r.pares[0]).toMatchObject({ a: 1, b: 2 })
    expect(r.comparados).toBeLessThan(80)
  })
  test('documento repetido em massa não é pulado', () => {
    const l = Array.from({ length: 70 }, (_, i): Registro => ({ id: i + 1, ficha: ficha({ documento: '11144477735' }) }))
    expect(detectar(l).pares).toHaveLength(2415)
  })
  test('base vazia', () => expect(detectar([])).toEqual({ pares: [], comparados: 0, possiveis: 0, blocosPulados: 0 }))
  test('chaves não se misturam entre campos', () => expect(chavesDeBloco(ficha({ documento: '11144477735', emails: meios('a+b@example.com') }))).toEqual(expect.arrayContaining(['d:11144477735', 'e:a@example.com', 'n:lima', 'p:ana+lima', 'j:analima'])))
})
