import type { ReactNode } from 'react'
import { formatarCep, formatarTelefone, type Endereco, type Ficha, type Papel } from '../../core/contato.ts'
import { formatarDocumento } from '../../core/documento.ts'
import { data } from '../kit/formato.ts'

export const NOME_PAPEL: Record<Papel, string> = { cliente: 'Cliente', fornecedor: 'Fornecedor', transportador: 'Transportador', parceiro: 'Parceiro' }

const Linha = (p: { rotulo: string; children: ReactNode }) => <div className="pauta"><dt>{p.rotulo}</dt><dd>{p.children}</dd></div>
const Rotulo = (p: { children: string }) => (p.children ? <em>{p.children}</em> : null)
const Onde = ({ e }: { e: Endereco }) => (
  <span>{[e.logradouro, e.numero].filter(Boolean).join(', ')}{e.complemento && `, ${e.complemento}`} <Rotulo>{e.rotulo}</Rotulo><small>{[e.bairro, [e.cidade, e.uf].filter(Boolean).join('/'), formatarCep(e.cep)].filter(Boolean).join(', ')}</small></span>
)

/** A ficha de papel: abas de papel no alto, nome sobre a linha vermelha e o resto na pauta. */
export function Cartela({ ficha: f, numero, acoes, documento, children }: { ficha: Ficha; numero: ReactNode; acoes?: ReactNode; documento?: ReactNode; children?: ReactNode }) {
  return (
    <article className="cartela">
      <ul className="orelhas">{f.papeis.map((p) => <li key={p} className={`papel-${p}`}>{NOME_PAPEL[p]}</li>)}</ul>
      <div className="papel">
        <header>
          <div><h2>{f.nome}</h2>{f.fantasia && f.fantasia !== f.nome && <p>{f.fantasia}</p>}</div>
          <span className="numero">{numero}</span>
        </header>
        <dl>
          <Linha rotulo={f.tipo === 'PF' ? 'CPF' : 'CNPJ'}>{documento ?? (f.documento ? <span className="mono">{formatarDocumento(f.documento)}</span> : <span className="mudo">Sem documento</span>)}</Linha>
          {f.ie && <Linha rotulo="Inscrição"><span className="mono">{f.ie}</span> <Rotulo>{f.ieUf}</Rotulo></Linha>}
          {f.telefones.length > 0 && <Linha rotulo="Telefone">{f.telefones.map((m) => <span key={m.valor}><a href={`tel:${m.valor.startsWith('+') ? '' : '+55'}${m.valor}`}>{formatarTelefone(m.valor)}</a> <Rotulo>{m.rotulo}</Rotulo></span>)}</Linha>}
          {f.emails.length > 0 && <Linha rotulo="E-mail">{f.emails.map((m) => <span key={m.valor}><a href={`mailto:${m.valor}`}>{m.valor}</a> <Rotulo>{m.rotulo}</Rotulo></span>)}</Linha>}
          {f.enderecos.length > 0 && <Linha rotulo="Endereço">{f.enderecos.map((e, i) => <Onde key={i} e={e} />)}</Linha>}
          {f.etiquetas.length > 0 && <Linha rotulo="Etiquetas"><span className="linha-flex">{f.etiquetas.map((e) => <span key={e} className="etiqueta">{e}</span>)}</span></Linha>}
          {f.observacao && <Linha rotulo="Anotação"><span className="anotacao">{f.observacao}</span></Linha>}
          {f.guardarAte && <Linha rotulo="Guardar até">{data(f.guardarAte)}</Linha>}
        </dl>
        {acoes && <footer>{acoes}</footer>}
        {children}
      </div>
    </article>
  )
}
