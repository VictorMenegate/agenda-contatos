import { useState, type ReactNode } from 'react'
import { formatarTelefone, linhaEndereco, type Endereco, type Ficha, type Meio, type Papel } from '../../core/contato.ts'
import { chaveDoItem, GRUPOS, mesclar, NOMES_LISTA, type Escolhas, type Grupo, type Lista } from '../../core/mesclar.ts'
import { api, useDados } from '../kit/api.ts'
import { data } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Estado, Selo, tentar, Topo } from '../kit/ui.tsx'
import type { Comparacao, Contato } from '../tipos.ts'
import { Cartela, NOME_PAPEL } from './Cartela.tsx'
import { Pontos, TOM } from './Duplicados.tsx'

const ROTULO: Record<Grupo | Lista, string> = { nome: 'Nome', identidade: 'Documento', fantasia: 'Fantasia', inscricao: 'Inscrição', observacao: 'Anotação', papeis: 'Papéis', telefones: 'Telefones', emails: 'E-mails', enderecos: 'Endereços', etiquetas: 'Etiquetas' }
const valor = (f: Ficha, g: Grupo) => (g === 'identidade' ? f.documento || (f.tipo === 'PF' ? 'Pessoa, sem documento' : 'Empresa, sem documento') : g === 'inscricao' ? [f.ie, f.ieUf].filter(Boolean).join(' ') : f[g])
const item = (l: Lista, x: unknown): ReactNode => (l === 'papeis' ? NOME_PAPEL[x as Papel] : l === 'etiquetas' ? (x as string) : l === 'emails' ? (x as Meio).valor : l === 'telefones' ? formatarTelefone((x as Meio).valor) : linhaEndereco(x as Endereco))

export function Mesclar({ a, b, aoMudar }: { a: string; b: string; aoMudar: () => void }) {
  const r = useDados<Comparacao>(`/api/duplicados/${a}/${b}`)
  return <>{r.dados ? <Bancada d={r.dados} aoMudar={aoMudar} /> : <><Topo titulo="Comparar" /><Estado carregando={r.carregando} erro={r.erro}>{null}</Estado></>}</>
}

function Bancada({ d, aoMudar }: { d: Comparacao; aoMudar: () => void }) {
  const [fica, setFica] = useState(d.a.id)
  const [escolhas, setEscolhas] = useState(d.sugestao)
  const [fora, setFora] = useState<Partial<Record<Lista, string[]>>>({})
  const [salvando, setSalvando] = useState(false)
  const lados = [d.a, d.b] as const
  const [v, p]: [Contato, Contato] = fica === d.a.id ? [d.a, d.b] : [d.b, d.a]
  const porLado = Object.fromEntries(Object.entries(escolhas).map(([g, id]) => [g, id === v.id ? 'a' : 'b'])) as Escolhas
  // A mesma função que o servidor usa para gravar desenha a prévia.
  const resultado = mesclar(v.ficha, p.ficha, porLado, fora)
  const grupos = (Object.keys(GRUPOS) as Grupo[]).filter((g) => g === 'identidade' ? d.a.ficha.documento || d.b.ficha.documento : valor(d.a.ficha, g) || valor(d.b.ficha, g))
  const alternar = (l: Lista, k: string) => setFora((f) => { const x = f[l] ?? []; return { ...f, [l]: x.includes(k) ? x.filter((y) => y !== k) : [...x, k] } })
  async function gravar() {
    setSalvando(true)
    const ok = await tentar(() => api('/api/mesclagens', 'POST', { vencedorId: v.id, perdedorId: p.id, versoes: { [v.id]: v.versao, [p.id]: p.versao }, escolhas, fora }), 'Mesclado. Dá para desfazer em Duplicados')
    setSalvando(false)
    if (ok) { aoMudar(); ir(`/contatos/${v.id}`) }
  }
  const diferentes = async () => { if (await tentar(() => api('/api/duplicados/descartar', 'POST', { a: d.a.id, b: d.b.id }), 'Não aparece mais')) { aoMudar(); ir('/duplicados') } }
  return (
    <>
      <Topo titulo="Comparar" sub={<a href="#/duplicados">Voltar aos duplicados</a>}>
        <Botao onClick={() => void diferentes()}>Não são iguais</Botao><Botao tipo="primario" disabled={salvando || !resultado.papeis.length} onClick={() => void gravar()}>Mesclar</Botao>
      </Topo>
      <div className="comparacao"><span className="nota-linha">{d.nivel ? <><b>{d.pontos}</b><Selo tom={TOM[d.nivel]}>{d.nivel}</Selo></> : <Selo>pouco parecidos</Selo>}</span><Pontos sinais={d.sinais} /></div>
      <div className="bancada">
        <section className="campos" aria-label="Escolha de campos">
          <div className="fila cabeca"><span />{lados.map((c) => (
            <label key={c.id}><input type="radio" name="fica" checked={fica === c.id} onChange={() => setFica(c.id)} /><span>nº {c.id}{fica === c.id && <Selo tom="destaque">fica</Selo>}<small>desde {data(c.criadoEm)}</small></span></label>
          ))}</div>
          {grupos.map((g) => (
            <div className="fila" key={g} role="group" aria-label={ROTULO[g]}><span>{ROTULO[g]}</span>{lados.map((c) => (
              <button key={c.id} type="button" className="opcao" aria-pressed={escolhas[g] === c.id} onClick={() => setEscolhas({ ...escolhas, [g]: c.id })}>{valor(c.ficha, g) || <span className="mudo">vazio</span>}</button>
            ))}</div>
          ))}
          {NOMES_LISTA.map((l) => {
            const itens = new Map<string, unknown>()
            for (const c of lados) for (const x of c.ficha[l]) if (!itens.has(chaveDoItem(l, x))) itens.set(chaveDoItem(l, x), x)
            if (!itens.size) return null
            return (
              <div className="fila lista" key={l} role="group" aria-label={ROTULO[l]}><span>{ROTULO[l]}</span><div>{[...itens].map(([k, x]) => {
                const donos = lados.filter((c) => (c.ficha[l] as unknown[]).some((y) => chaveDoItem(l, y) === k))
                return <label key={k} className="marcar"><input type="checkbox" checked={!fora[l]?.includes(k)} onChange={() => alternar(l, k)} /><span>{item(l, x)}</span><small>{donos.length === 2 ? 'nos dois' : `nº ${donos[0]!.id}`}</small></label>
              })}</div></div>
            )
          })}
        </section>
        <section aria-label="Resultado"><Cartela ficha={resultado} numero={`nº ${v.id}`} /></section>
      </div>
    </>
  )
}
