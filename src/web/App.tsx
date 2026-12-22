import { useDados } from './kit/api.ts'
import { useRota } from './kit/rota.ts'
import { Casca, Vazio } from './kit/ui.tsx'
import { Contatos } from './telas/Contatos.tsx'
import { Duplicados } from './telas/Duplicados.tsx'
import { Importar } from './telas/Importar.tsx'
import { Mesclar } from './telas/Mesclar.tsx'
import { Privacidade } from './telas/Privacidade.tsx'
import type { Geral } from './tipos.ts'

export function App() {
  const { partes } = useRota()
  const geral = useDados<Geral>('/api/resumo')
  const [tela = 'contatos', a, b] = partes
  const aoMudar = () => void geral.recarregar()
  return (
    <Casca nome="Cadastro de Contatos" itens={[
      { para: '/', rotulo: 'Contatos', ativo: tela === 'contatos' }, { para: '/duplicados', rotulo: 'Duplicados', conta: geral.dados?.duplicados },
      { para: '/importar', rotulo: 'Importar' }, { para: '/privacidade', rotulo: 'Titulares' },
    ]}>
      {tela === 'contatos' ? <Contatos id={Number(a) || undefined} etiquetas={geral.dados?.etiquetas ?? []} aoMudar={aoMudar} />
        : tela === 'duplicados' ? (a && b ? <Mesclar key={`${a}-${b}`} a={a} b={b} aoMudar={aoMudar} /> : <Duplicados aoMudar={aoMudar} />)
        : tela === 'importar' ? <Importar aoMudar={aoMudar} />
        : tela === 'privacidade' ? <Privacidade aoMudar={aoMudar} />
        : <><h1>Página não encontrada</h1><Vazio><a href="#/">Voltar aos contatos</a></Vazio></>}
    </Casca>
  )
}
