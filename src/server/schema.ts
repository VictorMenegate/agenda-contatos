import type { Db } from './db.ts'

export { semear } from './semente.ts'

export function criarTabelas(db: Db) {
  // secure_delete zera no arquivo o que foi apagado: sem isso, o dado anonimizado continuaria legível nas páginas livres.
  db.exec(`
  PRAGMA secure_delete = ON;
  CREATE TABLE IF NOT EXISTS contato (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo TEXT NOT NULL CHECK (tipo IN ('PF','PJ')),
    nome TEXT NOT NULL CHECK (nome <> ''),
    letra TEXT NOT NULL,
    fantasia TEXT NOT NULL DEFAULT '',
    documento TEXT NOT NULL DEFAULT '' CHECK (documento = '' OR length(documento) = CASE tipo WHEN 'PF' THEN 11 ELSE 14 END),
    ie TEXT NOT NULL DEFAULT '', ie_uf TEXT NOT NULL DEFAULT '',
    observacao TEXT NOT NULL DEFAULT '',
    guardar_ate TEXT NOT NULL DEFAULT '',
    busca TEXT NOT NULL,
    situacao TEXT NOT NULL DEFAULT 'ativo' CHECK (situacao IN ('ativo','arquivado','mesclado','anonimizado')),
    mesclado_em INTEGER REFERENCES contato(id),
    versao INTEGER NOT NULL DEFAULT 1,
    criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL,
    CHECK ((situacao = 'mesclado') = (mesclado_em IS NOT NULL)), CHECK (mesclado_em <> id)
  );
  CREATE INDEX IF NOT EXISTS contato_documento ON contato(documento) WHERE documento <> '';
  CREATE INDEX IF NOT EXISTS contato_lista ON contato(situacao, busca);
  CREATE INDEX IF NOT EXISTS contato_mesclado ON contato(mesclado_em) WHERE mesclado_em IS NOT NULL;
  CREATE TABLE IF NOT EXISTS papel (
    contato_id INTEGER NOT NULL REFERENCES contato(id), papel TEXT NOT NULL CHECK (papel IN ('cliente','fornecedor','transportador','parceiro')),
    PRIMARY KEY (contato_id, papel)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS etiqueta (contato_id INTEGER NOT NULL REFERENCES contato(id), ordem INTEGER NOT NULL, etiqueta TEXT NOT NULL, PRIMARY KEY (contato_id, etiqueta)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS etiqueta_nome ON etiqueta(etiqueta);
  CREATE TABLE IF NOT EXISTS meio (
    contato_id INTEGER NOT NULL REFERENCES contato(id), tipo TEXT NOT NULL CHECK (tipo IN ('email','telefone')), ordem INTEGER NOT NULL,
    valor TEXT NOT NULL, rotulo TEXT NOT NULL DEFAULT '', PRIMARY KEY (contato_id, tipo, valor)
  ) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS meio_valor ON meio(valor);
  CREATE TABLE IF NOT EXISTS endereco (
    contato_id INTEGER NOT NULL REFERENCES contato(id), ordem INTEGER NOT NULL, rotulo TEXT NOT NULL, cep TEXT NOT NULL, logradouro TEXT NOT NULL, numero TEXT NOT NULL,
    complemento TEXT NOT NULL, bairro TEXT NOT NULL, cidade TEXT NOT NULL, uf TEXT NOT NULL, PRIMARY KEY (contato_id, ordem)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS evento (
    id INTEGER PRIMARY KEY AUTOINCREMENT, contato_id INTEGER NOT NULL REFERENCES contato(id), quando TEXT NOT NULL,
    texto TEXT NOT NULL, mudancas TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(mudancas))
  );
  CREATE INDEX IF NOT EXISTS evento_contato ON evento(contato_id, id);
  CREATE TABLE IF NOT EXISTS mesclagem (
    id INTEGER PRIMARY KEY AUTOINCREMENT, vencedor_id INTEGER NOT NULL REFERENCES contato(id), perdedor_id INTEGER NOT NULL REFERENCES contato(id), quando TEXT NOT NULL,
    antes TEXT, depois TEXT, desfeita_em TEXT, expurgada_em TEXT,
    CHECK (vencedor_id <> perdedor_id), CHECK ((antes IS NULL) = (depois IS NULL)), CHECK (antes IS NOT NULL OR desfeita_em IS NOT NULL OR expurgada_em IS NOT NULL)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS mesclagem_viva ON mesclagem(perdedor_id) WHERE desfeita_em IS NULL;
  CREATE INDEX IF NOT EXISTS mesclagem_vencedor ON mesclagem(vencedor_id);
  CREATE TABLE IF NOT EXISTS descarte (
    a_id INTEGER NOT NULL REFERENCES contato(id), b_id INTEGER NOT NULL REFERENCES contato(id), quando TEXT NOT NULL, PRIMARY KEY (a_id, b_id), CHECK (a_id < b_id)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS importacao (
    id INTEGER PRIMARY KEY, arquivo TEXT NOT NULL, quando TEXT NOT NULL, criados INTEGER NOT NULL, completados INTEGER NOT NULL, ignorados INTEGER NOT NULL, erros INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS pedido_titular (
    id INTEGER PRIMARY KEY, contato_id INTEGER NOT NULL REFERENCES contato(id), tipo TEXT NOT NULL CHECK (tipo IN ('exportação','anonimização')), quando TEXT NOT NULL, protocolo TEXT NOT NULL DEFAULT ''
  );`)
}
