export const SEPARADORES = [';', ',', '\t', '|'] as const

/** Lê o arquivo inteiro: aspas, aspas dobradas e quebra de linha dentro do campo. Cada linha guarda o número dela no arquivo. */
export function lerCsv(texto: string, sep: string): { n: number; campos: string[] }[] {
  const t = texto.replace(/^\uFEFF/, '')
  const linhas: { n: number; campos: string[] }[] = []
  let campos: string[] = []
  let campo = ''
  let aspas = false
  let n = 1
  let inicio = 1
  const fechar = () => {
    campos.push(campo)
    if (campos.some((c) => c.trim())) linhas.push({ n: inicio, campos })
    campos = []; campo = ''
  }
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++ }
      else if (c === '"') aspas = false
      else { if (c === '\n') n++; campo += c }
    } else if (c === '"' && !campo.trim()) { campo = ''; aspas = true }
    else if (c === sep) { campos.push(campo); campo = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; n++; fechar(); inicio = n }
    else campo += c
  }
  if (campo || campos.length) fechar()
  return linhas
}

/** Vence o separador que dá o mesmo número de colunas (mais de uma) no maior número de linhas. */
export function detectarSeparador(texto: string): string {
  let melhor: { sep: string; nota: number } = { sep: ';', nota: 0 }
  for (const sep of SEPARADORES) {
    const linhas = lerCsv(texto.slice(0, 20000), sep).slice(0, 30)
    const colunas = linhas[0]?.campos.length ?? 0
    if (colunas < 2) continue
    const nota = (linhas.filter((l) => l.campos.length === colunas).length / linhas.length) * 100 + Math.min(colunas, 30)
    if (nota > melhor.nota) melhor = { sep, nota }
  }
  return melhor.sep
}

/** Planilha executa célula que começa assim. O apóstrofo faz virar texto. */
const PERIGO = /^[=+\-@\t\r]/
export const protegerCelula = (v: string) => (PERIGO.test(v) || /^'[=+\-@]/.test(v) ? `'${v}` : v)
export const desprotegerCelula = (v: string) => (/^''?[=+\-@\t\r]/.test(v) ? v.slice(1) : v)

export function gerarCsv(linhas: string[][], sep = ';') {
  const celula = (v: string) => { const p = protegerCelula(v); return p.includes(sep) || /["\n\r]/.test(p) ? `"${p.replaceAll('"', '""')}"` : p }
  return `\uFEFF${linhas.map((l) => l.map(celula).join(sep)).join('\r\n')}\r\n`
}

/** UTF-8 quando o arquivo é UTF-8 válido; senão, o Windows-1252 que o Excel antigo grava. */
export function decodificar(bytes: Uint8Array) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return new TextDecoder('windows-1252').decode(bytes) }
}
