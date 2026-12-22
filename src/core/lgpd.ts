import type { Ficha } from './contato.ts'

/** Dia civil em São Paulo: à noite, a data em UTC já virou. */
export const hojeEm = (agora: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora)

/** Motivo que impede a anonimização, ou null. A guarda vale até o fim do dia marcado. */
export function impedimento(f: Ficha, agora: Date): string | null {
  if (f.tipo !== 'PF') return 'Só pessoa física é titular de dados'
  if (f.guardarAte && f.guardarAte >= hojeEm(agora)) return `Guarda obrigatória até ${f.guardarAte.split('-').reverse().join('/')}`
  return null
}

/** Sobra só o que não identifica ninguém: papéis e a UF, para as contagens continuarem fechando. */
export function anonimizar(f: Ficha, id: number): Ficha {
  const uf = f.enderecos[0]?.uf ?? ''
  return {
    tipo: f.tipo, nome: `Titular anonimizado ${id}`, fantasia: '', documento: '', ie: '', ieUf: '', observacao: '', guardarAte: '', papeis: [...f.papeis], etiquetas: [], emails: [], telefones: [],
    enderecos: uf ? [{ rotulo: '', cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf }] : [],
  }
}
