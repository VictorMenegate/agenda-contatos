import { FICHA_VAZIA, type Ficha } from '../src/core/contato.ts'

export const ficha = (e: Partial<Ficha> = {}): Ficha => ({ ...structuredClone(FICHA_VAZIA), papeis: ['cliente'], nome: 'Ana Lima', ...e })
export const meios = (...v: string[]) => v.map((valor) => ({ valor, rotulo: '' }))
export const endereco = (cep: string, numero = '1') => ({ rotulo: '', cep, logradouro: 'Rua A', numero, complemento: '', bairro: '', cidade: 'São Paulo', uf: 'SP' })
