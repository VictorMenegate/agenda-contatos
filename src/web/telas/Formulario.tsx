import { useState } from 'react'
import { FICHA_VAZIA, formatarCep, formatarTelefone, PAPEIS, type Endereco, type Ficha } from '../../core/contato.ts'
import { analisarDocumento } from '../../core/documento.ts'
import { analisarInscricao, UFS } from '../../core/inscricao.ts'
import { api } from '../kit/api.ts'
import { Botao, Campo, Dialogo, tentar } from '../kit/ui.tsx'
import type { Contato } from '../tipos.ts'
import { NOME_PAPEL } from './Cartela.tsx'

const ENDERECO: Endereco = { rotulo: '', cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' }
const comLinhas = (f: Ficha): Ficha => ({
  ...f, emails: f.emails.length ? f.emails : [{ valor: '', rotulo: '' }],
  telefones: f.telefones.length ? f.telefones.map((t) => ({ ...t, valor: formatarTelefone(t.valor) })) : [{ valor: '', rotulo: '' }],
  enderecos: (f.enderecos.length ? f.enderecos : [ENDERECO]).map((e) => ({ ...e, cep: formatarCep(e.cep) })),
})
const Uf = (p: { id?: string; valor: string; aoTrocar: (v: string) => void }) => <select id={p.id} aria-label="UF" value={p.valor} onChange={(e) => p.aoTrocar(e.target.value)}><option value="">UF</option>{UFS.map((u) => <option key={u}>{u}</option>)}</select>

export function Formulario({ contato, aoFechar, aoSalvar }: { contato?: Contato; aoFechar: () => void; aoSalvar: (id: number) => void }) {
  const [f, setF] = useState<Ficha>(() => comLinhas(contato ? contato.ficha : { ...FICHA_VAZIA, papeis: ['cliente'] }))
  const [etiquetas, setEtiquetas] = useState(f.etiquetas.join(', '))
  const [trocarDoc, setTrocarDoc] = useState(!contato?.ficha.documento)
  const [documento, setDocumento] = useState('')
  const [salvando, setSalvando] = useState(false)
  const por = (e: Partial<Ficha>) => setF((x) => ({ ...x, ...e }))
  const doc = documento.trim() ? analisarDocumento(documento) : null
  const tipo = doc?.ok ? doc.tipo : f.tipo
  const ie = f.ie.trim() ? analisarInscricao(f.ie, f.ieUf) : null
  const endereco = (i: number, e: Partial<Endereco>) => por({ enderecos: f.enderecos.map((x, j) => (j === i ? { ...x, ...e } : x)) })

  const lista = (campo: 'emails' | 'telefones', rotulo: string, exemplo: string) => (
    <fieldset><legend>{rotulo}</legend>
      {f[campo].map((m, i) => (
        <div className="meio" key={i}>
          <input aria-label={rotulo} type={campo === 'emails' ? 'email' : 'tel'} placeholder={exemplo} value={m.valor} onChange={(e) => por({ [campo]: f[campo].map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)) })} />
          <input aria-label="Rótulo" placeholder="rótulo" value={m.rotulo} onChange={(e) => por({ [campo]: f[campo].map((x, j) => (j === i ? { ...x, rotulo: e.target.value } : x)) })} />
          <Botao tipo="fantasma" pequeno aria-label="Remover" onClick={() => por({ [campo]: f[campo].filter((_, j) => j !== i) })}>×</Botao>
        </div>
      ))}
      <Botao pequeno onClick={() => por({ [campo]: [...f[campo], { valor: '', rotulo: '' }] })}>Mais um</Botao>
    </fieldset>
  )
  async function enviar() {
    setSalvando(true)
    const corpo = { ...f, tipo, etiquetas: etiquetas.split(',').map((t) => t.trim()).filter(Boolean), documento: trocarDoc ? documento : undefined }
    await tentar(async () => {
      if (contato) { await api(`/api/contatos/${contato.id}`, 'PUT', { ...corpo, versao: contato.versao }); aoSalvar(contato.id) }
      else aoSalvar((await api<{ id: number }>('/api/contatos', 'POST', corpo)).id)
    }, 'Contato salvo')
    setSalvando(false)
  }
  return (
    <Dialogo largo titulo={contato ? 'Editar contato' : 'Novo contato'} aoFechar={aoFechar} pe={<><Botao onClick={aoFechar}>Cancelar</Botao><Botao tipo="primario" disabled={salvando} onClick={() => void enviar()}>Salvar</Botao></>}>
      <div className="grade g2">
        <Campo rotulo="Nome">{(id) => <input id={id} autoFocus value={f.nome} onChange={(e) => por({ nome: e.target.value })} />}</Campo>
        <div className="campo"><label htmlFor="doc">CPF ou CNPJ</label>
          {trocarDoc ? <input id="doc" className="mono" value={documento} onChange={(e) => setDocumento(e.target.value)} placeholder="000.000.000-00" />
            : <span className="linha-flex"><input id="doc" className="mono cresce" disabled value={contato!.ficha.documento} /><Botao onClick={() => setTrocarDoc(true)}>Trocar</Botao></span>}
          {doc && <small className={doc.ok ? 'tom-bom' : 'tom-ruim'}>{doc.ok ? `${doc.tipo === 'PF' ? 'CPF' : 'CNPJ'} válido` : doc.motivo}</small>}
          {trocarDoc && contato?.ficha.documento && !documento && <small className="tom-aviso">Vazio apaga o atual</small>}
        </div>
        {!doc?.ok && trocarDoc && <Campo rotulo="Tipo">{(id) => <select id={id} value={f.tipo} onChange={(e) => por({ tipo: e.target.value as Ficha['tipo'] })}><option value="PF">Pessoa</option><option value="PJ">Empresa</option></select>}</Campo>}
        {tipo === 'PJ' && <Campo rotulo="Fantasia">{(id) => <input id={id} value={f.fantasia} onChange={(e) => por({ fantasia: e.target.value })} />}</Campo>}
        <div className="campo"><label htmlFor="ie">Inscrição estadual</label>
          <span className="linha-flex sem-quebra"><input id="ie" className="mono cresce" placeholder="número ou isento" value={f.ie} onChange={(e) => por({ ie: e.target.value })} /><Uf valor={f.ieUf} aoTrocar={(ieUf) => por({ ieUf })} /></span>
          {ie && <small className={!ie.ok ? 'tom-ruim' : ie.conferida ? 'tom-bom' : ''}>{!ie.ok ? ie.motivo : ie.conferida ? 'Dígito confere' : ie.valor === 'ISENTO' ? 'Isento' : `Dígito de ${f.ieUf} não é conferido`}</small>}
        </div>
      </div>
      <fieldset><legend>Papéis</legend><div className="linha-flex">{PAPEIS.map((p) => (
        <label key={p} className="marcar"><input type="checkbox" checked={f.papeis.includes(p)} onChange={(e) => por({ papeis: e.target.checked ? [...f.papeis, p] : f.papeis.filter((x) => x !== p) })} />{NOME_PAPEL[p]}</label>
      ))}</div></fieldset>
      <div className="grade g2">{lista('telefones', 'Telefones', '(11) 90000-0000')}{lista('emails', 'E-mails', 'nome@example.com')}</div>
      <fieldset><legend>Endereços</legend>
        {f.enderecos.map((e, i) => (
          <div className="endereco" key={i}>
            {([['cep', 'CEP'], ['logradouro', 'Rua'], ['numero', 'Número'], ['complemento', 'Complemento'], ['bairro', 'Bairro'], ['cidade', 'Cidade']] as const).map(([c, r]) => <input key={c} className={`e-${c}`} aria-label={r} placeholder={r} value={e[c]} onChange={(x) => endereco(i, { [c]: x.target.value })} />)}
            <Uf valor={e.uf} aoTrocar={(uf) => endereco(i, { uf })} />
            <input aria-label="Rótulo" placeholder="rótulo" value={e.rotulo} onChange={(x) => endereco(i, { rotulo: x.target.value })} />
            <Botao tipo="fantasma" pequeno aria-label="Remover endereço" onClick={() => por({ enderecos: f.enderecos.filter((_, j) => j !== i) })}>×</Botao>
          </div>
        ))}
        <Botao pequeno onClick={() => por({ enderecos: [...f.enderecos, ENDERECO] })}>Mais um</Botao>
      </fieldset>
      <div className="grade g2">
        <Campo rotulo="Etiquetas" dica="Separe por vírgula">{(id) => <input id={id} value={etiquetas} onChange={(e) => setEtiquetas(e.target.value)} />}</Campo>
        <Campo rotulo="Guardar até" dica="Prazo legal; impede anonimizar antes">{(id) => <input id={id} type="date" value={f.guardarAte} onChange={(e) => por({ guardarAte: e.target.value })} />}</Campo>
      </div>
      <Campo rotulo="Anotação">{(id) => <textarea id={id} rows={3} value={f.observacao} onChange={(e) => por({ observacao: e.target.value })} />}</Campo>
    </Dialogo>
  )
}
