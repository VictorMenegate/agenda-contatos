import { FICHA_VAZIA, type Entrada } from '../core/contato.ts'
import { verificadoresCnpj, verificadoresCpf } from '../core/documento.ts'
import { sugerir } from '../core/mesclar.ts'
import type { Db } from './db.ts'
import { contato } from './repositorio.ts'
import { anonimizarTitular, criar, dadosDoTitular, descartarPar, editar, importar, mesclarContatos, situar } from './servicos.ts'

/** Raízes claramente de exemplo: 999.999.0nn para CPF e 99.999.9nn para CNPJ. */
const cpf = (n: number) => { const b = `999999${String(n).padStart(3, '0')}`; return b + verificadoresCpf(b) }
const cnpj = (raiz: string, filial = '0001') => raiz + filial + verificadoresCnpj(raiz + filial)
const cnpjN = (n: number, filial?: string) => cnpj(`999999${String(n).padStart(2, '0')}`, filial)

const PESSOAS = `Adélia Quintanilha|Amaro Lustosa|Anselmo Figueiró|Benedita Couraça|Bento Vilarinho|Caetana Moscoso|Cícero Alvarenga|Clarice Montanha|Dalva Pimentel|Davi Sertório|Diná Carvalhal|Eloá Bittencourt|Ernesto Paiol|Estela Marinheiro|Fabrício Loureiro|Flora Itaparica|Gaspar Mendonça|Gilda Serpa|Heitor Cascais|Helena Boaventura|Iara Castanheira|Inácio Ribeira|Janaína Pedreira|Joaquim Tavora|Jurema Salgueiro|Laerte Bonfim|Lídia Arantes|Luzia Campestre|Manoel Trigueiro|Matilde Aroeira|Moacir Lagoa|Nádia Figueira|Noel Pitangueira|Odete Varanda|Olavo Cerqueira|Perla Montenegro|Quitéria Sampaio|Raul Jequitibá|Rosa Ventania|Rute Marmeleiro|Samuel Cordilheira|Selma Outeiro|Teodoro Lamego|Ubirajara Fontes|Valquíria Neves|Vicente Alambique|Xisto Barbacena|Yolanda Porto|Zélia Mirante`.split('|')
const EMPRESAS = `Papel Aurora Distribuidora Ltda|Papel Aurora|fornecedor;Grafite & Cor Materiais Artísticos Ltda|Grafite & Cor|fornecedor;Colégio Horizonte Azul Ltda|Horizonte Azul|cliente;Encadernadora Lombada Firme ME|Lombada Firme|fornecedor,cliente;Livraria Página Virada Ltda|Página Virada|cliente;Tintas Nanquim do Vale Ltda|Nanquim do Vale|fornecedor;Escritório Balancete Contábil Ltda|Balancete|cliente;Rota Sul Transportes Ltda|Rota Sul|transportador;Expresso Serra Mansa Ltda|Serra Mansa|transportador;Clipes e Cia Atacado Ltda|Clipes e Cia|fornecedor;Estúdio Traço Livre ME|Traço Livre|cliente,parceiro;Ateliê Origami da Praça ME|Origami da Praça|cliente;Carimbos Ponto Final Ltda|Ponto Final|fornecedor;Oficina de Letras Itacolomi Ltda|Itacolomi|parceiro`.split(';')
const LUGARES = [['São Paulo', 'SP', '01000', 'Rua das Resmas', 'Centro', '11'], ['Campinas', 'SP', '13000', 'Avenida do Papel', 'Vila Nova', '19'], ['Curitiba', 'PR', '80000', 'Rua do Estojo', 'Batel', '41'], ['Porto Alegre', 'RS', '90000', 'Rua da Aquarela', 'Floresta', '51'], ['Belo Horizonte', 'MG', '30000', 'Rua do Caderno', 'Savassi', '31'], ['Joinville', 'SC', '89200', 'Rua do Compasso', 'América', '47'], ['Niterói', 'RJ', '24000', 'Travessa do Giz', 'Icaraí', '21']] as const
const ETIQUETAS = ['atacado', 'escola', 'revista', 'prazo 30', 'retira na loja', 'newsletter', 'feira 2026']

/** Dados fictícios e determinísticos, com datas relativas a hoje. Só entram com o banco vazio. */
export function semear(db: Db, hoje = new Date()) {
  if (db.get('SELECT 1 FROM contato LIMIT 1')) return
  let x = 20261
  const sorte = (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n) }
  const dia = (atras: number, hora = 14) => { const d = new Date(hoje.getTime() - atras * 864e5); d.setUTCHours(hora, sorte(60), 0, 0); return d > hoje ? hoje : d }
  let telefone = 1
  const fone = (ddd: string) => `(${ddd}) 90000-${String(telefone++).padStart(4, '0')}`
  const correio = (nome: string) => `${nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`
  const base = (e: Partial<Entrada>): Entrada => ({ ...structuredClone(FICHA_VAZIA), papeis: ['cliente'], ...e })
  const lugar = (i: number, rotulo = '') => { const l = LUGARES[i % LUGARES.length]!; return { rotulo, cep: `${l[2]}${String(100 + sorte(800)).padStart(3, '0')}`, logradouro: l[3], numero: String(10 + sorte(900)), complemento: '', bairro: l[4], cidade: l[0], uf: l[1] } }

  db.tx(() => {
    const ids: Record<string, number> = {}
    const novo = (nome: string, atras: number, e: Partial<Entrada>) => (ids[nome] = criar(db, dia(atras), base({ nome, ...e })))

    novo('Abigail Albuquerque Prado', 610, {
      documento: '999.999.900-' + verificadoresCpf('999999900'), papeis: ['cliente', 'parceiro'], etiquetas: ['atacado', 'feira 2026', 'newsletter'], observacao: 'Prefere retirar às quintas. Compra papel de aquarela para as oficinas.',
      emails: [{ valor: 'abigail.prado@example.com', rotulo: 'pessoal' }, { valor: 'oficina.abigail@example.com', rotulo: 'ateliê' }], telefones: [{ valor: '(11) 90000-0090', rotulo: 'celular' }],
      enderecos: [{ rotulo: 'casa', cep: '01000-120', logradouro: 'Rua das Resmas', numero: '148', complemento: 'apto 32', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' }, { rotulo: 'ateliê', cep: '01000-455', logradouro: 'Largo do Pincel', numero: '9', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' }],
    })
    novo('Abigail Prado', 95, { emails: [{ valor: 'abigail.prado@example.com', rotulo: '' }], telefones: [{ valor: '011 90000 0090', rotulo: 'whatsapp' }], etiquetas: ['escola'], enderecos: [] })

    PESSOAS.forEach((nome, i) => {
      const l = LUGARES[i % LUGARES.length]!
      novo(nome, 40 + sorte(700), {
        documento: i % 6 === 5 ? '' : cpf(i + 1), emails: i % 9 === 8 ? [] : [{ valor: correio(nome), rotulo: '' }], telefones: [{ valor: fone(l[5]), rotulo: 'celular' }],
        enderecos: i % 5 === 4 ? [] : [lugar(i)], etiquetas: i % 3 ? [ETIQUETAS[sorte(ETIQUETAS.length)]!] : [], papeis: i % 13 === 12 ? ['cliente', 'parceiro'] : ['cliente'],
        guardarAte: i % 7 === 3 ? new Date(hoje.getTime() + (300 + sorte(1200)) * 864e5).toISOString().slice(0, 10) : '',
      })
    })
    const IES: Record<string, string> = { SP: '110.042.490.114', PR: '123.45678-50', RS: '224/3658792', SC: '251.040.852' }
    EMPRESAS.forEach((linha, i) => {
      const [nome = '', fantasia = '', papeis = ''] = linha.split('|')
      const e = lugar(i, 'sede')
      novo(nome, 200 + sorte(600), {
        documento: i === 0 ? '11.222.333/0001-81' : i === 1 ? '12.ABC.345/01DE-35' : i === 2 ? '12.345.678/0001-95' : i % 5 === 4 ? cnpj(`EXEMPL${String(i).padStart(2, '0')}`) : cnpjN(i), fantasia, papeis: papeis.split(','),
        ie: IES[e.uf] ?? 'ISENTO', ieUf: IES[e.uf] ? e.uf : '', emails: [{ valor: `contato@${fantasia.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '')}.example.com`, rotulo: 'geral' }],
        telefones: [{ valor: fone(LUGARES[i % LUGARES.length]![5]), rotulo: 'comercial' }], enderecos: [e], etiquetas: papeis.includes('fornecedor') ? ['prazo 30'] : [],
      })
    })

    const copia = (nome: string) => contato(db, ids[nome]!).ficha
    // Duplicados de propósito, cada um denunciado por um sinal diferente.
    novo('Tiago Souza Meirelles', 320, { documento: cpf(80), telefones: [{ valor: fone('11'), rotulo: '' }], emails: [{ valor: 'tiago.meirelles@example.com', rotulo: '' }], enderecos: [lugar(0)], etiquetas: ['revista'] })
    novo('Thiago Sousa Meireles', 21, { telefones: [{ valor: '(41) 90000-0201', rotulo: '' }], emails: [{ valor: 'tiago.meirelles+promo@example.com', rotulo: '' }] })
    novo('Meirelles, Tiago', 12, { telefones: copia('Tiago Souza Meirelles').telefones })
    novo('Aurora Distribuidora de Papel', 60, { tipo: 'PJ', papeis: ['fornecedor'], telefones: copia('Papel Aurora Distribuidora Ltda').telefones, emails: [{ valor: 'vendas@papelaurora.example.com', rotulo: 'vendas' }], etiquetas: ['atacado'] })
    novo('Colégio Horizonte Azul Unidade Norte', 150, { tipo: 'PJ', fantasia: 'Horizonte Azul', documento: cnpj('12345678', '0002'), emails: copia('Colégio Horizonte Azul Ltda').emails, enderecos: [lugar(2, 'unidade')], etiquetas: ['escola'] })
    novo('Joaquim Távora', 33, { emails: [{ valor: 'jtavora@example.com', rotulo: '' }], telefones: [{ valor: '(31) 90000-0202', rotulo: '' }] })
    novo('Helena Boa Ventura', 8, { telefones: copia('Helena Boaventura').telefones, etiquetas: ['retira na loja'] })
    novo('Livraria Pagina Virada', 5, { tipo: 'PJ', papeis: ['cliente', 'parceiro'], emails: copia('Livraria Página Virada Ltda').emails, telefones: [{ valor: '(41) 3000-0044', rotulo: 'loja' }] })
    novo('Rosa Ventania', 70, { telefones: [{ valor: '(47) 90000-0203', rotulo: '' }], enderecos: [lugar(5)] })
    novo('Rosana Ventania', 69, { telefones: copia('Rosa Ventania').telefones })
    descartarPar(db, dia(30), ids['Rosa Ventania']!, ids['Rosana Ventania']!)

    // Uma mesclagem já feita, com desfazer disponível.
    novo('Manuel Trigueiro', 48, { emails: [{ valor: 'manoel.trigueiro@example.com', rotulo: '' }], telefones: [{ valor: '(11) 90000-0204', rotulo: 'trabalho' }], etiquetas: ['prazo 30'] })
    const [m1, m2] = [contato(db, ids['Manoel Trigueiro']!), contato(db, ids['Manuel Trigueiro']!)]
    mesclarContatos(db, dia(9), { vencedorId: m1.id, perdedorId: m2.id, versoes: { [m1.id]: m1.versao, [m2.id]: m2.versao }, escolhas: sugerir(m1.ficha, m2.ficha), fora: {} })

    const abigail = contato(db, ids['Abigail Albuquerque Prado']!)
    editar(db, dia(41), abigail.id, abigail.versao, { ...abigail.ficha, documento: undefined, telefones: [...abigail.ficha.telefones, { valor: '(11) 3000-0190', rotulo: 'ateliê' }] })
    situar(db, dia(80), ids['Xisto Barbacena']!, 'arquivado')
    novo('Lourival Extinto', 400, { documento: cpf(90), emails: [{ valor: 'lourival@example.com', rotulo: '' }], enderecos: [lugar(3)] })
    dadosDoTitular(db, dia(26), ids['Gilda Serpa']!, 'ATD-0031')
    anonimizarTitular(db, dia(17), ids['Lourival Extinto']!, 'ATD-0034')
    importar(db, dia(3), { arquivo: 'feira-escolar.csv', existentes: 'completar', csv: `Nome;Documento;E-mail;Celular;Cidade;UF;Tags\nBrígida Tamoio;${cpf(61)};brigida.tamoio@example.com;(11) 90000-0301;São Paulo;SP;feira 2026\nOtávio Peçanha;${cpf(62)};otavio.pecanha@example.com;(11) 90000-0302;Osasco;SP;feira 2026\nDalva Pimentel;${cpf(9)};dalva.feira@example.com;;;;feira 2026\nWanda Capibaribe;${cpf(63)};wanda@example;(11) 90000-0304;São Paulo;SP;feira 2026` })
  })
}
