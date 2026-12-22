import type { Avaliacao, Nivel, Sinal } from '../core/duplicados.ts'
import type { Leitura, LinhaLida } from '../core/importar.ts'
import type { Grupo } from '../core/mesclar.ts'
import type { Resumo } from '../server/app.ts'
import type { Contato, Evento } from '../server/repositorio.ts'

export type { Contato, Evento, Nivel, Resumo, Sinal }
export interface Geral { contatos: number; duplicados: number; etiquetas: string[] }
export interface Lista { total: number; letras: { letra: string; n: number }[]; contatos: Resumo[] }
export interface Detalhe extends Contato { parecidos: (Resumo & { pontos: number; nivel: Nivel })[]; absorvidos: number[]; historico: Evento[]; impedimento: string | null }
export interface ParVisto { a: Resumo; b: Resumo; pontos: number; nivel: Nivel; sinais: Sinal[] }
export interface Duplicados { comparados: number; possiveis: number; blocosPulados: number; pares: ParVisto[]; descartados: { a: Resumo; b: Resumo; quando: string }[] }
export interface Comparacao extends Avaliacao { a: Contato; b: Contato; sugestao: Record<Grupo, number> }
export interface Mesclagem { id: number; quando: string; desfeitaEm: string | null; expurgadaEm: string | null; vencedorId: number; vencedor: string; perdedorId: number; perdedor: string }
export type LinhaPrevia = Omit<LinhaLida, 'ficha'>
export interface Previa extends Omit<Leitura, 'linhas'> { linhas: LinhaPrevia[] }
export interface Importacao { id: number; arquivo: string; quando: string; criados: number; completados: number; ignorados: number; erros: number }
export type Titular = Resumo & { fichas: number; impedimento: string | null }
export interface PedidoTitular { id: number; contatoId: number; nome: string; tipo: string; quando: string; protocolo: string }
