import { useState } from 'react'
import { api, useDados } from '../kit/api.ts'
import { data, numero } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Abas, avisar, Botao, Cartao, Estado, Selo, Tabela, tentar, Topo, Vazio } from '../kit/ui.tsx'
import type { Duplicados as Dados, Mesclagem, Nivel, Resumo, Sinal } from '../tipos.ts'

export const TOM: Record<Nivel, 'ruim' | 'aviso' | 'neutro'> = { alta: 'ruim', média: 'aviso', baixa: 'neutro' }
const NOMES_CAMPO: Record<string, string> = { nome: 'nome', identidade: 'documento', fantasia: 'fantasia', inscricao: 'inscrição', observacao: 'anotação', guardarAte: 'guarda', papeis: 'papéis', etiquetas: 'etiquetas', emails: 'e-mails', telefones: 'telefones', enderecos: 'endereços' }

/** A soma dos sinais, cada um com o tamanho dos seus pontos. */
export function Pontos({ sinais }: { sinais: Sinal[] }) {
  return (
    <div className="pontos">
      <div className="regua" aria-hidden="true">{sinais.filter((s) => s.pontos > 0).map((s) => <i key={s.sinal} className={`s-${s.sinal.normalize('NFD').replace(/[^a-z]/g, '')}`} style={{ flexGrow: s.pontos }} />)}<i className="resto" style={{ flexGrow: Math.max(0, 100 - sinais.reduce((t, s) => t + Math.max(0, s.pontos), 0)) }} /></div>
      <ul>{sinais.map((s) => <li key={s.sinal} className={s.pontos < 0 ? 'tom-ruim' : ''}><i className={`s-${s.sinal.normalize('NFD').replace(/[^a-z]/g, '')}`} />{s.detalhe} <b>{s.pontos > 0 ? `+${s.pontos}` : s.pontos}</b></li>)}</ul>
    </div>
  )
}
const Mini = ({ c }: { c: Resumo }) => (
  <div className="mini"><a href={`#/contatos/${c.id}`}>{c.nome}</a><small>{[c.documento, c.telefone, c.email, c.cidade].filter(Boolean).slice(0, 3).map((t) => <span key={t}>{t}</span>)}</small><em>nº {c.id}</em></div>
)

export function Duplicados({ aoMudar }: { aoMudar: () => void }) {
  const r = useDados<Dados>('/api/duplicados')
  const m = useDados<Mesclagem[]>('/api/mesclagens')
  const [aba, setAba] = useState<'abertos' | 'descartados' | 'mesclados'>('abertos')
  const mudou = () => { void r.recarregar(); void m.recarregar(); aoMudar() }
  const d = r.dados
  const marcar = async (rota: string, a: Resumo, b: Resumo, ok: string) => { if (await tentar(() => api(`/api/duplicados/${rota}`, 'POST', { a: a.id, b: b.id }), ok)) mudou() }
  const desfazer = (x: Mesclagem) => tentar(async () => {
    const { mantidos } = await api<{ mantidos: string[] }>(`/api/mesclagens/${x.id}/desfazer`, 'POST')
    avisar(mantidos.length ? `Separados. Editado depois e mantido: ${mantidos.map((k) => NOMES_CAMPO[k]).join(', ')}` : 'Separados como antes')
    mudou()
  })
  return (
    <>
      <Topo titulo="Duplicados" sub={d && `${numero(d.comparados)} comparações no lugar de ${numero(d.possiveis)}${d.blocosPulados ? `, ${numero(d.blocosPulados)} ${d.blocosPulados === 1 ? 'grupo grande pulado' : 'grupos grandes pulados'}` : ''}`} />
      <Abas atual={aba} aoTrocar={setAba} itens={[{ id: 'abertos', rotulo: 'Para revisar', conta: d?.pares.length }, { id: 'descartados', rotulo: 'Não são iguais', conta: d?.descartados.length }, { id: 'mesclados', rotulo: 'Mesclados', conta: m.dados?.length }]} />
      {aba === 'mesclados' ? (
        <Estado {...m}><Cartao><Tabela linhas={m.dados ?? []} chave={(x) => x.id} vazio="Nenhuma mesclagem ainda" colunas={[
          { titulo: 'Ficou', ver: (x) => <><a href={`#/contatos/${x.vencedorId}`}>{x.vencedor}</a><small>nº {x.vencedorId}</small></> },
          { titulo: 'Entrou nele', ver: (x) => <>{x.perdedor}<small>nº {x.perdedorId}</small></> },
          { titulo: 'Quando', ver: (x) => data(x.quando) },
          { titulo: '', num: true, ver: (x) => (x.expurgadaEm ? <Selo>Dados apagados</Selo> : x.desfeitaEm ? <Selo>Desfeita em {data(x.desfeitaEm)}</Selo> : <Botao pequeno onClick={() => void desfazer(x)}>Desfazer</Botao>) },
        ]} /></Cartao></Estado>
      ) : (
        <Estado {...r}>
          <div className="pares">
            {aba === 'abertos' ? d?.pares.map((p) => (
              <article key={`${p.a.id}-${p.b.id}`} className="par">
                <div className={`nota tom-${TOM[p.nivel]}`}><b>{p.pontos}</b><Selo tom={TOM[p.nivel]}>{p.nivel}</Selo></div>
                <div className="lados"><Mini c={p.a} /><Mini c={p.b} /></div>
                <Pontos sinais={p.sinais} />
                <div className="acoes"><Botao pequeno onClick={() => void marcar('descartar', p.a, p.b, 'Não aparece mais')}>Não são iguais</Botao><Botao pequeno tipo="primario" onClick={() => ir(`/duplicados/${p.a.id}/${p.b.id}`)}>Comparar</Botao></div>
              </article>
            )) : d?.descartados.map((p) => (
              <article key={`${p.a.id}-${p.b.id}`} className="par descartado">
                <div className="lados"><Mini c={p.a} /><Mini c={p.b} /></div>
                <div className="acoes"><span className="mudo">{data(p.quando)}</span><Botao pequeno onClick={() => void marcar('reabrir', p.a, p.b, 'Par reaberto')}>Reabrir</Botao></div>
              </article>
            ))}
          </div>
          {!(aba === 'abertos' ? d?.pares : d?.descartados)?.length && <Vazio>{aba === 'abertos' ? 'Nenhum par para revisar' : 'Nenhum par descartado'}</Vazio>}
        </Estado>
      )}
    </>
  )
}
