import { useDeferredValue, useState } from 'react'
import { PAPEIS } from '../../core/contato.ts'
import { baixar, useDados } from '../kit/api.ts'
import { numero } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Dialogo, Estado, tentar, Topo, Vazio } from '../kit/ui.tsx'
import type { Lista } from '../tipos.ts'
import { NOME_PAPEL } from './Cartela.tsx'
import { FichaAberta } from './FichaAberta.tsx'
import { Formulario } from './Formulario.tsx'

const LETRAS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ#']

export function Contatos({ id, etiquetas, aoMudar }: { id?: number; etiquetas: string[]; aoMudar: () => void }) {
  const [q, setQ] = useState('')
  const [papel, setPapel] = useState('')
  const [etiqueta, setEtiqueta] = useState('')
  const [letra, setLetra] = useState('')
  const [situacao, setSituacao] = useState('ativo')
  const [limite, setLimite] = useState(200)
  const [novo, setNovo] = useState(false)
  const [exportando, setExportando] = useState(false)
  const filtro = new URLSearchParams({ situacao, ...(q && { q }), ...(papel && { papel }), ...(etiqueta && { etiqueta }), ...(letra && { letra }) }).toString()
  const lista = useDados<Lista>(useDeferredValue(`/api/contatos?${filtro}&limite=${limite}`))
  const d = lista.dados
  const contagem = new Map(d?.letras.map((l) => [l.letra, l.n]))
  const aberto = id ?? d?.contatos[0]?.id
  const mudou = () => { void lista.recarregar(); aoMudar() }
  let anterior = ''
  return (
    <>
      <Topo titulo="Contatos" sub={d && `${numero(d.total)} ${situacao === 'ativo' ? (d.total === 1 ? 'ativo' : 'ativos') : (d.total === 1 ? 'arquivado' : 'arquivados')}`}>
        <Botao onClick={() => setExportando(true)} disabled={!d?.total}>Exportar</Botao>
        <Botao tipo="primario" onClick={() => setNovo(true)}>Novo contato</Botao>
      </Topo>
      <div className={`fichario ${id ? 'com-ficha' : ''}`}>
        <section className="gaveta" aria-label="Lista de contatos">
          <div className="filtros">
            <input type="search" placeholder="Nome, telefone, e-mail, cidade" aria-label="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
            <select aria-label="Papel" value={papel} onChange={(e) => setPapel(e.target.value)}><option value="">Papel</option>{PAPEIS.map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}</select>
            <select aria-label="Etiqueta" value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)}><option value="">Etiqueta</option>{etiquetas.map((e) => <option key={e}>{e}</option>)}</select>
            <select aria-label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}><option value="ativo">Ativos</option><option value="arquivado">Arquivados</option></select>
          </div>
          <div className="gaveta-corpo">
            <div className="nomes">
              {!d ? <Estado carregando={lista.carregando} erro={lista.erro}>{null}</Estado> : !d.contatos.length ? <Vazio>Nenhum contato assim</Vazio> : d.contatos.map((c) => {
                const l = c.nome.normalize('NFD').charAt(0).toUpperCase()
                const inicial = /[A-Z]/.test(l) ? l : '#'
                const cabeca = inicial !== anterior
                anterior = inicial
                return (
                  <div key={c.id}>
                    {cabeca && <h3>{inicial}</h3>}
                    <a href={`#/contatos/${c.id}`} aria-current={c.id === aberto ? 'true' : undefined}>
                      <i className={`papel-${c.papeis[0]}`} title={NOME_PAPEL[c.papeis[0]!]} /><b>{c.nome}</b><small>{c.cidade || c.telefone || c.email || 'Sem contato'}</small>
                    </a>
                  </div>
                )
              })}
              {d && d.contatos.length < d.total && <Botao tipo="fantasma" onClick={() => setLimite((n) => Math.min(5000, n + 300))}>Mostrar mais</Botao>}
            </div>
            <div className="letras" role="group" aria-label="Letra">{LETRAS.map((l) => (
              <button key={l} type="button" aria-pressed={letra === l} aria-label={`${l}, ${contagem.get(l) ?? 0}`} disabled={!contagem.get(l) && letra !== l} onClick={() => setLetra(letra === l ? '' : l)}>{l}</button>
            ))}</div>
          </div>
        </section>
        <section className="mesa" aria-label="Ficha">
          {id && <a className="voltar" href="#/">Todos os contatos</a>}
          {aberto && <FichaAberta key={aberto} id={aberto} aoMudar={mudou} />}
        </section>
      </div>
      {novo && <Formulario aoFechar={() => setNovo(false)} aoSalvar={(n) => { setNovo(false); mudou(); ir(`/contatos/${n}`) }} />}
      {exportando && <Exportar filtro={filtro} total={d?.total ?? 0} aoFechar={() => setExportando(false)} />}
    </>
  )
}

function Exportar({ filtro, total, aoFechar }: { filtro: string; total: number; aoFechar: () => void }) {
  const [completos, setCompletos] = useState(false)
  return (
    <Dialogo titulo="Exportar CSV" aoFechar={aoFechar} pe={<Botao tipo="primario" onClick={async () => { if (await tentar(() => baixar(`/api/exportar?${filtro}${completos ? '&documentos=completos' : ''}`, 'contatos.csv'), 'Arquivo gerado')) aoFechar() }}>Baixar {numero(total)}</Botao>}>
      <p>{total === 1 ? 'Um contato' : `${numero(total)} contatos`}, com os filtros da lista.</p>
      <label className="linha-flex"><input type="checkbox" checked={completos} onChange={(e) => setCompletos(e.target.checked)} />CPF completo</label>
      {completos && <p className="tom-aviso">Fica registrado no histórico de cada pessoa.</p>}
    </Dialogo>
  )
}
