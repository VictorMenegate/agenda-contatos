import { useState } from 'react'
import { api, salvar, useDados } from '../kit/api.ts'
import { data } from '../kit/formato.ts'
import { useRota } from '../kit/rota.ts'
import { Botao, Campo, Cartao, Dialogo, Estado, Selo, Tabela, tentar, Topo, Vazio } from '../kit/ui.tsx'
import type { PedidoTitular, Titular } from '../tipos.ts'

export function Privacidade({ aoMudar }: { aoMudar: () => void }) {
  const { busca } = useRota()
  const [texto, setTexto] = useState(busca.get('q') ?? '')
  const [q, setQ] = useState(texto)
  const pedidos = useDados<PedidoTitular[]>('/api/pedidos-titular')
  const mudou = () => { void pedidos.recarregar(); aoMudar() }
  return (
    <>
      <Topo titulo="Titulares" />
      <form className="procurar" onSubmit={(e) => { e.preventDefault(); setQ(texto.trim()) }}>
        <label htmlFor="titular">CPF, e-mail ou telefone completo</label>
        <div><input id="titular" type="search" value={texto} onChange={(e) => setTexto(e.target.value)} /><Botao type="submit" tipo="primario">Procurar</Botao></div>
      </form>
      {q && <Achados key={q} q={q} aoMudar={mudou} />}
      <Cartao titulo="Pedidos atendidos"><Estado {...pedidos}><Tabela linhas={pedidos.dados ?? []} chave={(p) => p.id} vazio="Nenhum pedido ainda" colunas={[
        { titulo: 'Titular', ver: (p) => <a href={`#/contatos/${p.contatoId}`}>{p.nome}</a> }, { titulo: 'Pedido', ver: (p) => <Selo tom={p.tipo === 'exportação' ? 'destaque' : 'neutro'}>{p.tipo}</Selo> },
        { titulo: 'Protocolo', ver: (p) => p.protocolo || <span className="mudo">sem protocolo</span> }, { titulo: 'Quando', num: true, ver: (p) => data(p.quando) },
      ]} /></Estado></Cartao>
    </>
  )
}

function Achados({ q, aoMudar }: { q: string; aoMudar: () => void }) {
  const r = useDados<Titular[]>(`/api/titulares?q=${encodeURIComponent(q)}`)
  const [acao, setAcao] = useState<{ t: Titular; tipo: 'dados' | 'anonimizar' }>()
  return (
    <Estado {...r}>
      {!r.dados?.length ? <Vazio>Ninguém com esse dado</Vazio> : r.dados.map((t) => (
        <article className="titular" key={t.id}>
          <div><a href={`#/contatos/${t.id}`}>{t.nome}</a><small>{[t.documento, t.telefone, t.cidade].filter(Boolean).map((x) => <span key={x}>{x}</span>)}</small></div>
          <div className="linha-flex">{t.fichas > 1 && <Selo>{t.fichas} fichas mescladas</Selo>}{t.impedimento && <Selo tom="aviso">{t.impedimento}</Selo>}</div>
          <div className="acoes"><Botao onClick={() => setAcao({ t, tipo: 'dados' })}>Entregar dados</Botao><Botao tipo="perigo" disabled={!!t.impedimento} onClick={() => setAcao({ t, tipo: 'anonimizar' })}>Anonimizar</Botao></div>
        </article>
      ))}
      {acao && <Atender {...acao} aoFechar={() => setAcao(undefined)} aoConcluir={() => { setAcao(undefined); void r.recarregar(); aoMudar() }} />}
    </Estado>
  )
}

function Atender({ t, tipo, aoFechar, aoConcluir }: { t: Titular; tipo: 'dados' | 'anonimizar'; aoFechar: () => void; aoConcluir: () => void }) {
  const [protocolo, setProtocolo] = useState('')
  const [certeza, setCerteza] = useState(false)
  const apagar = tipo === 'anonimizar'
  const atender = async () => {
    const ok = await tentar(async () => {
      const r = await api<unknown>(`/api/titulares/${t.id}/${tipo}`, 'POST', { protocolo })
      if (!apagar) salvar(JSON.stringify(r, null, 2), `titular-${t.id}.json`, 'application/json')
    }, apagar ? 'Dados pessoais apagados' : 'Arquivo gerado')
    if (ok) aoConcluir()
  }
  return (
    <Dialogo titulo={apagar ? 'Anonimizar' : 'Entregar dados'} aoFechar={aoFechar} pe={<><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo={apagar ? 'perigo' : 'primario'} disabled={apagar && !certeza} onClick={() => void atender()}>{apagar ? 'Apagar dados' : 'Baixar JSON'}</Botao></>}>
      <p><b>{t.nome}</b>{t.fichas > 1 && `, ${t.fichas} fichas`}</p>
      <Campo rotulo="Protocolo">{(id) => <input id={id} value={protocolo} maxLength={40} onChange={(e) => setProtocolo(e.target.value)} />}</Campo>
      {apagar && <label className="linha-flex"><input type="checkbox" checked={certeza} onChange={(e) => setCerteza(e.target.checked)} />Não dá para voltar atrás. Apagar mesmo assim</label>}
    </Dialogo>
  )
}
