import { useState } from 'react'
import { formatarDocumento } from '../../core/documento.ts'
import { api, useDados } from '../kit/api.ts'
import { data } from '../kit/formato.ts'
import { Botao, Estado, Selo, tentar } from '../kit/ui.tsx'
import type { Detalhe } from '../tipos.ts'
import { Cartela } from './Cartela.tsx'
import { Formulario } from './Formulario.tsx'

export function FichaAberta({ id, aoMudar }: { id: number; aoMudar: () => void }) {
  const r = useDados<Detalhe>(`/api/contatos/${id}`)
  const [doc, setDoc] = useState('')
  const [editando, setEditando] = useState(false)
  const c = r.dados
  if (!c) return <Estado carregando={r.carregando} erro={r.erro}>{null}</Estado>
  const mudou = () => { setDoc(''); void r.recarregar(); aoMudar() }
  const vivo = c.situacao === 'ativo' || c.situacao === 'arquivado'
  const revelar = () => tentar(async () => { setDoc((await api<{ documento: string }>(`/api/contatos/${id}/documento`, 'POST')).documento); void r.recarregar() })
  return (
    <>
      {c.parecidos.map((p) => (
        <a key={p.id} className="parecido" href={`#/duplicados/${Math.min(id, p.id)}/${Math.max(id, p.id)}`}><b>{p.pontos}</b><span>Parecido com <strong>{p.nome}</strong></span><u>Comparar</u></a>
      ))}
      <Cartela ficha={c.ficha} numero={`nº ${c.id}`}
        documento={c.ficha.tipo === 'PF' && c.ficha.documento ? (
          <span className="linha-flex"><span className="mono">{doc ? formatarDocumento(doc) : c.ficha.documento}</span><Botao pequeno tipo="fantasma" onClick={() => (doc ? setDoc('') : void revelar())}>{doc ? 'Esconder' : 'Mostrar'}</Botao></span>
        ) : undefined}
        acoes={vivo ? <>
          <Botao tipo="primario" onClick={() => setEditando(true)}>Editar</Botao>
          <Botao onClick={async () => { if (await tentar(() => api(`/api/contatos/${id}/situacao`, 'POST', { situacao: c.situacao === 'ativo' ? 'arquivado' : 'ativo' }), c.situacao === 'ativo' ? 'Arquivado' : 'Reativado')) mudou() }}>{c.situacao === 'ativo' ? 'Arquivar' : 'Reativar'}</Botao>
          {c.situacao === 'arquivado' && <Selo tom="aviso">Arquivado</Selo>}
        </> : c.situacao === 'mesclado' ? <><Selo tom="aviso">Mesclado</Selo><a href={`#/contatos/${c.mescladoEm}`}>Abrir o nº {c.mescladoEm}</a></> : <Selo>Anonimizado</Selo>}
      />
      <section className="verso">
        <h3>Histórico</h3>
        <ol>{c.historico.map((h) => (
          <li key={h.id}><time dateTime={h.quando}>{data(h.quando)}</time><div><b>{h.texto}</b>{h.contatoId !== id && <span className="mudo"> no nº {h.contatoId}</span>}
            {h.mudancas.map((m) => <p key={m.campo}>{m.campo}: {m.de && <del>{m.de}</del>} {m.para && <ins>{m.para}</ins>}</p>)}</div></li>
        ))}</ol>
      </section>
      {editando && <Formulario contato={c} aoFechar={() => setEditando(false)} aoSalvar={() => { setEditando(false); mudou() }} />}
    </>
  )
}
