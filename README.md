# Cadastro de Contatos

Cadastro de clientes e fornecedores com validação fiscal, busca de duplicados e mesclagem que dá para desfazer.

![Lista em ordem alfabética ao lado da ficha aberta, com o aviso de um contato parecido](docs/inicio.png)

As pessoas, as empresas e os documentos são fictícios. Não há consulta à Receita, a CEP nem a qualquer serviço externo.

## O que faz

- **Fichas** de pessoa e empresa com vários papéis, telefones, e-mails, endereços e etiquetas, busca sem acento e índice por letra.
- **Documentos**: CPF, CNPJ numérico e alfanumérico, e inscrição estadual. O CPF aparece mascarado, e mostrá-lo inteiro fica no histórico.
- **Duplicados** com pontuação aberta: cada sinal (documento, nome, e-mail, telefone, endereço) mostra quantos pontos deu.
- **Mesclagem campo a campo**, com prévia, histórico das duas fichas e desfazer.
- **CSV**: descobre separador e codificação, sugere o campo de cada coluna, mostra o que vai acontecer com cada linha e devolve um arquivo só com os erros. A exportação neutraliza fórmulas.
- **Pedidos de titular (LGPD)**: acha a pessoa por um dado exato, entrega tudo em JSON ou anonimiza, respeitando o prazo legal de guarda.

![Comparação de dois contatos, com a escolha de cada campo e a ficha resultante](docs/mesclar.png)

## Como rodar

Precisa de Node 22.18 ou mais novo e pnpm.

```sh
pnpm install
pnpm build
pnpm start      # http://localhost:3000
```

Para desenvolver, `pnpm dev` abre a interface em http://localhost:5173 com a API na porta 3000. O banco é um arquivo SQLite (`app.db`), criado com dados de exemplo na primeira vez.

### Demo no navegador

`pnpm build:demo` gera `dist-demo/`, uma página estática em que a mesma API roda dentro da página, sobre SQLite em WebAssembly. Recarregar volta aos dados de exemplo.

## Decisões técnicas

**Um documento diferente veta.** Dois CPFs válidos e distintos são duas pessoas, mesmo com nome, e-mail e telefone iguais; dois CNPJs de mesma raiz são matriz e filial. Sem o veto, a soma dos outros sinais sugeriria juntar uma família ou uma rede de lojas. O custo: quem foi cadastrado com o documento de outra pessoa não aparece como duplicado. Os pesos e cortes foram escolhidos à mão, não calibrados com uma base real.

**Blocagem em vez de todos com todos.** Só se comparam fichas com alguma chave em comum: documento, e-mail, telefone, som de uma palavra do nome ou primeira e última palavras. Um teste compara o resultado com a busca exaustiva numa base sintética de 660 fichas e exige os mesmos pares. Grupo com mais de 60 fichas (um sobrenome muito comum) é pulado, e a tela avisa; nele, só se acha quem também divide outra chave.

**Desfazer em três vias.** A mesclagem guarda a ficha antes e depois. Ao desfazer, o que continua como a mesclagem deixou volta ao que era, e o que alguém editou nesse meio-tempo fica. A ficha absorvida nunca é apagada, só aponta para a outra, e o histórico das duas aparece junto sem mover registro. Em cadeia, desfaz-se da mais recente para a mais antiga.

**CNPJ alfanumérico sem caso especial.** Cada caractere vale o código ASCII menos 48, o que mantém 0 a 9 e dá 17 ao A. A mesma conta de módulo 11 serve aos dois formatos. Os dois dígitos verificadores continuam numéricos.

**Anonimizar alcança as cópias.** O dado pessoal também está nas fichas mescladas, no antes e depois do histórico e nos retratos do desfazer. Tudo é apagado na mesma transação, e o teste varre todas as tabelas procurando o nome, o CPF e o e-mail. O `secure_delete` do SQLite zera o espaço liberado no arquivo principal. Ficam o papel, a UF e o registro do pedido.

### O que ele não resolve

- Não há login nem perfis: o histórico diz o quê e quando, mas não quem. Mascarar o CPF evita exposição na tela, não substitui controle de acesso.
- Validar documento é conferir os dígitos. Não diz se ele existe nem de quem é.
- A inscrição estadual tem o dígito conferido em SP, RJ, PR, SC e RS. Nos outros estados, só o formato.
- Backups e arquivos já exportados não são alcançados pela anonimização. O protocolo do pedido é texto livre: não escreva nele dado pessoal.
- A importação aceita até 5.000 linhas, mas só foi testada com arquivos sintéticos pequenos. Cada linha traz no máximo um endereço, e a exportação leva o primeiro endereço e até dois e-mails e telefones.

## Estrutura

```
src/core/     regras puras: documentos, semelhança, duplicados, mesclagem, CSV e titular
src/server/   esquema, semente, repositório, serviços e rotas (Hono + SQLite)
src/web/      telas em React; a prévia da mesclagem usa a mesma função que grava
src/demo/     adaptador de banco para o navegador
tests/        regras e API
```

## Testes

`pnpm check` roda tipos, testes e build. `CHROMIUM=/caminho/do/chromium pnpm captura` refaz as imagens de `docs/` e falha se houver erro no console ou rolagem lateral.

## Licença

MIT
