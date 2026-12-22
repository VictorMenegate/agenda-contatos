import { useEffect, useRef, useState } from 'react'
import { decodificar, gerarCsv } from '../../core/csv.ts'
import { formatarDocumento, verificadoresCnpj, verificadoresCpf } from '../../core/documento.ts'
import { DESTINOS, REPETIVEIS, type Destino, type Mapa, type Situacao } from '../../core/importar.ts'
import { api, salvar, useDados } from '../kit/api.ts'
import { data, numero } from '../kit/formato.ts'
import { useRota } from '../kit/rota.ts'
import { Abas, avisar, Botao, Cartao, Selo, Tabela, tentar, Topo, Vazio, type Tom } from '../kit/ui.tsx'
import type { Importacao, Previa } from '../tipos.ts'

const cpf = (n: number, zeros = '999999') => { const b = zeros + String(n).padStart(3, '0'); return b + verificadoresCpf(b) }
const EXEMPLO = `Razão Social;CPF/CNPJ;E-mail;Celular;Fone;Município;UF;CEP;Tags;Vendedor
Aurélia Campanário;${cpf(501)};aurelia@example.com;(11) 90000-0501;;São Paulo;SP;01000-210;atacado;Loja
"Pontual, Régua e Cia Ltda";11.444.777/0001-61;compras@pontual.example.com;;(41) 3000-0502;Curitiba;PR;80000-140;"escola, prazo 30";Feira
Papel Aurora Distribuidora Ltda;11.222.333/0001-81;financeiro@papelaurora.example.com;;;;;;;Loja
Silvério Brejaúba;${Number(cpf(503, '099999'))};silverio@example.com;011 90000-0503;;Belo Horizonte;MG;30000-330;;Loja
Jacinta Pau-Brasil;${cpf(504).slice(0, 10)}${(Number(cpf(504)[10]) + 1) % 10};jacinta@example.com;(21) 90000-0504;;Niterói;RJ;24000-120;;Feira
Aurélia Campanario;${cpf(501)};aurelia@example.com;(11) 90000-0501;;São Paulo;SP;;;Feira
Tomé Varjão;;tome.varjao@example;(47) 90000-0506;;Joinville;SC;89200-100;;Loja
Ofélia Mangabeira;;ofelia@example.com;90000-0507;;Campinas;SP;13000-410;;Loja
Nanquim & Giz Estúdio ME;${formatarDocumento(`NQG1Z9990001${verificadoresCnpj('NQG1Z9990001')}`)};oi@nanquimgiz.example.com;(51) 90000-0508;;Porto Alegre;RS;90000-250;atacado;Feira
Belarmino Tucum;;belarmino@example.com;(11) 90000-0509;;São Paulo;SP;1000230;newsletter;Loja
`
const NOME_SITUACAO: Record<Situacao, string> = { novo: 'Novo', existe: 'Já existe', repetida: 'Repetida', erro: 'Erro' }
const TOM: Record<Situacao, Tom> = { novo: 'bom', existe: 'destaque', repetida: 'neutro', erro: 'ruim' }
const NOME_SEPARADOR: Record<string, string> = { ';': 'ponto e vírgula', ',': 'vírgula', '\t': 'tabulação', '|': 'barra' }

export function Importar({ aoMudar }: { aoMudar: () => void }) {
  const { busca } = useRota()
  const [arquivo, setArquivo] = useState<{ nome: string; csv: string } | null>(() => (busca.has('exemplo') ? { nome: 'exemplo.csv', csv: EXEMPLO } : null))
  const historico = useDados<Importacao[]>('/api/importacoes')
  const entrada = useRef<HTMLInputElement>(null)
  const [sobre, setSobre] = useState(false)
  const abrir = (f?: File) => { if (f) void tentar(async () => setArquivo({ nome: f.name, csv: decodificar(new Uint8Array(await f.arrayBuffer())) })) }
  return (
    <>
      <Topo titulo="Importar" sub={arquivo?.nome}>{arquivo && <Botao onClick={() => setArquivo(null)}>Outro arquivo</Botao>}</Topo>
      {arquivo ? <Conferir key={arquivo.nome + arquivo.csv.length} {...arquivo} aoTerminar={() => { setArquivo(null); void historico.recarregar(); aoMudar() }} /> : (
        <div className={`soltar ${sobre ? 'sobre' : ''}`} onDragOver={(e) => { e.preventDefault(); setSobre(true) }} onDragLeave={() => setSobre(false)} onDrop={(e) => { e.preventDefault(); setSobre(false); abrir(e.dataTransfer.files[0]) }}>
          <input ref={entrada} type="file" accept=".csv,.txt,.tsv,text/csv" hidden onChange={(e) => { abrir(e.target.files?.[0]); e.target.value = '' }} />
          <p>Solte um CSV aqui</p>
          <div className="linha-flex"><Botao tipo="primario" onClick={() => entrada.current!.click()}>Escolher arquivo</Botao><Botao onClick={() => setArquivo({ nome: 'exemplo.csv', csv: EXEMPLO })}>Usar exemplo</Botao></div>
        </div>
      )}
      {!arquivo && <Cartao titulo="Importações"><Tabela linhas={historico.dados ?? []} chave={(i) => i.id} vazio="Nenhuma importação ainda" colunas={[
        { titulo: 'Arquivo', ver: (i) => i.arquivo }, { titulo: 'Quando', ver: (i) => data(i.quando) }, { titulo: 'Criados', num: true, ver: (i) => numero(i.criados) }, { titulo: 'Completados', num: true, ver: (i) => numero(i.completados) },
        { titulo: 'Ignorados', num: true, ver: (i) => numero(i.ignorados) }, { titulo: 'Erros', num: true, ver: (i) => numero(i.erros) },
      ]} /></Cartao>}
    </>
  )
}

function Conferir({ nome, csv, aoTerminar }: { nome: string; csv: string; aoTerminar: () => void }) {
  const [mapa, setMapa] = useState<Mapa>()
  const [previa, setPrevia] = useState<Previa>()
  const [erro, setErro] = useState('')
  const [ver, setVer] = useState<Situacao | 'todas'>('todas')
  const [existentes, setExistentes] = useState<'ignorar' | 'completar'>('completar')
  const [gravando, setGravando] = useState(false)
  useEffect(() => {
    let vale = true
    api<Previa>('/api/importacoes/previa', 'POST', { csv, mapa }).then((p) => { if (vale) { setPrevia(p); setErro('') } }, (e: Error) => { if (vale) setErro(e.message) })
    return () => { vale = false }
  }, [csv, mapa])
  if (!previa) return erro ? <div className="erro" role="alert">{erro}</div> : <div className="carregando" role="status" aria-label="Carregando"><i /><i /></div>
  const conta = (s: Situacao) => previa.linhas.filter((l) => l.situacao === s).length
  const linhas = previa.linhas.filter((l) => ver === 'todas' || l.situacao === ver)
  const gravar = conta('novo') + (existentes === 'completar' ? conta('existe') : 0)
  const mapear = (i: number, d: Destino | null) => setMapa(previa.mapa.map((m, j) => (j === i ? d : m === d && d && !REPETIVEIS.includes(d) ? null : m)))
  async function importar() {
    setGravando(true)
    const ok = await tentar(async () => {
      const r = await api<Importacao>('/api/importacoes', 'POST', { arquivo: nome, csv, mapa: previa!.mapa, existentes })
      avisar(`${r.criados} criados, ${r.completados} completados, ${r.ignorados + r.erros} de fora`)
    })
    setGravando(false)
    if (ok) aoTerminar()
  }
  const baixarErros = () => salvar(gerarCsv([[...previa.cabecalho, 'Motivo'], ...previa.linhas.filter((l) => l.erros.length).map((l) => [...previa.cabecalho.map((_, i) => l.campos[i] ?? ''), l.erros.join('. ')])], previa.separador), 'erros.csv', 'text/csv;charset=utf-8')
  return (
    <>
      {erro && <div className="erro" role="alert">{erro}</div>}
      <Cartao className="previa">
        <div className="previa-topo">
          <Abas atual={ver} aoTrocar={setVer} itens={[{ id: 'todas', rotulo: 'Todas', conta: previa.linhas.length }, ...(['novo', 'existe', 'repetida', 'erro'] as const).map((s) => ({ id: s, rotulo: NOME_SITUACAO[s], conta: conta(s) }))]} />
          <span className="mudo">Separado por {NOME_SEPARADOR[previa.separador]}</span>
        </div>
        <div className="rolagem"><table>
          <thead><tr><th>Linha</th><th>Situação</th>{previa.cabecalho.map((c, i) => (
            <th key={i} className={previa.mapa[i] ? '' : 'sem-campo'}><span>{c || `Coluna ${i + 1}`}</span>
              <select aria-label={`Campo de ${c}`} value={previa.mapa[i] ?? ''} onChange={(e) => mapear(i, (e.target.value || null) as Destino | null)}><option value="">Ignorar</option>{(Object.keys(DESTINOS) as Destino[]).map((d) => <option key={d} value={d}>{DESTINOS[d]}</option>)}</select></th>
          ))}</tr></thead>
          <tbody>{linhas.slice(0, 200).map((l) => (
            <tr key={l.n}><td className="num">{l.n}</td><td className="situacao"><Selo tom={TOM[l.situacao]}>{NOME_SITUACAO[l.situacao]}</Selo>{l.contatoId && <> <a href={`#/contatos/${l.contatoId}`}>nº {l.contatoId}</a></>}{l.erros.map((e) => <small key={e} className="tom-ruim">{e}</small>)}{l.situacao !== 'erro' && l.avisos.map((e) => <small key={e}>{e}</small>)}</td>
              {previa.cabecalho.map((_, i) => <td key={i} className={previa.mapa[i] ? '' : 'sem-campo'}>{l.campos[i]}</td>)}</tr>
          ))}</tbody>
        </table></div>
        {!linhas.length && <Vazio>Nenhuma linha assim</Vazio>}
        {linhas.length > 200 && <p className="mudo mais">Mostrando 200 de {numero(linhas.length)}</p>}
      </Cartao>
      <div className="fechar-importacao">
        <label className="linha-flex">Quem já existe<select value={existentes} onChange={(e) => setExistentes(e.target.value as typeof existentes)}><option value="completar">Completar o que falta</option><option value="ignorar">Deixar como está</option></select></label>
        <span className="cresce" />
        {conta('erro') > 0 && <Botao onClick={baixarErros}>Baixar erros</Botao>}
        <Botao tipo="primario" disabled={gravando || !gravar || !!erro} onClick={() => void importar()}>Importar {numero(gravar)}</Botao>
      </div>
    </>
  )
}
