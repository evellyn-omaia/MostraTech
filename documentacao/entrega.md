# Relatório — infraestrutura Spark sem custos

Refatoração de 03/12/2026, branch `develop`. A aplicação usa somente Firebase Authentication, Realtime Database e Firebase Hosting estático. Não há upgrade de plano, cartão, conta de faturamento, servidor pago, créditos temporários ou serviço de imagens adicional. O custo obrigatório permanece **R$ 0,00 enquanto o projeto continuar no Spark e dentro das cotas**. Ao esgotar recursos, o serviço pode ficar indisponível; o código não contrata capacidade adicional.

## Arquitetura anterior e atual

| Área | Antes | Agora e justificativa |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite, React Router, Lucide | Preservados, com as quatro etapas públicas e três seções administrativas |
| Administração | callable `administrar` | REST autenticada ao RTDB; regras verificam o perfil administrativo ativo no banco |
| Voto | callable `registrarVoto` e transação no backend | PUT no caminho único protegido por regras imutáveis; servidor valida janela, identidade e relações |
| Ranking | triggers, lotes e projeções persistidas | Um listener administrativo dos votos da edição; cálculo determinístico local; CSV da mesma fonte |
| Imagens | Storage e claims de `autorizarUpload` | Canvas comprime imagens e envia a um nó separado no RTDB, protegido para administradores |
| Hosting | configuração obrigatória para Vercel | Hosting estático Spark, SPA, HTTPS e domínio gratuito; `vercel.json` removido |
| Contratos | dentro de `functions/src` | `frontend/src/contratos/mostra.ts`, sem dependência de backend |
| Dependências | firebase-admin e firebase-functions | Pacote de Functions e regras Storage removidos; SDK web Firebase mantido para Auth e listeners administrativos |

Não foi recriado o sistema, projeto Firebase, conta administrativa ou base organizacional. Nenhum dado real foi escrito, importado, apagado ou migrado. `frontend/.env.local` foi preservado e continua ignorado. Os exemplos de dados existentes não são importados automaticamente. Functions e Storage não aparecem nos alvos de deploy ou emuladores. O SDK web Firebase inclui vários produtos no pacote npm, mas a aplicação não importa seus módulos de Functions ou Storage.

## Gratuidade e condições verificadas

Fontes oficiais consultadas em 03/12/2026: [preços Firebase](https://firebase.google.com/pricing), [planos Spark/Blaze](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans), [limites RTDB](https://firebase.google.com/docs/database/usage/limits), [faturamento RTDB](https://firebase.google.com/docs/database/usage/billing), [cotas Hosting](https://firebase.google.com/docs/hosting/usage-quotas-pricing), [limites Auth](https://firebase.google.com/docs/auth/limits), [Auth com Identity Platform](https://firebase.google.com/docs/auth), [termos Firebase](https://firebase.google.com/terms) e [mudança obrigatória do Storage para Blaze](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024).

| Serviço | Plano / custo | Cartão / cobrança automática | Limites e condições | Ao atingir a cota |
| --- | --- | --- | --- | --- |
| Authentication | Spark / R$ 0 | Não / não enquanto Spark | E-mail/senha e Google; criação: 100 contas/hora/IP; confirmação: 1000 e-mails/dia; recuperação: 150/dia. Com Identity Platform, conferir limite de 3000 usuários ativos/dia | Operações limitadas/recusadas; aguardar recuperação da cota |
| Realtime Database | Spark / R$ 0 | Não / não enquanto Spark | 100 conexões simultâneas, 1 GB armazenado, 10 GB de download/mês | Novas conexões ou operações podem falhar; indisponibilidade exige reduzir consumo/aguardar, sem upgrade automático |
| Fotografias no RTDB | Dentro do Spark / R$ 0 | Não / não enquanto Spark | Mesmas cotas do banco; até 273091 caracteres por conteúdo, aproximadamente 200 KiB binários + Base64 | Upload ou leitura indisponível ao esgotar o banco |
| Firebase Hosting tradicional | Spark / R$ 0 | Não / não enquanto Spark | 10 GB de armazenamento. A tabela de preços informa 360 MB/dia de transferência; o guia de Hosting informa 10 GB/mês. Planejar conservadoramente para ambas as janelas e conferir Usage | Armazenamento cheio impede novos deploys; tráfego excedido pode desativar o site até renovar a cota |
| Git/GitHub | Repositório existente / R$ 0 nesta arquitetura | Nenhum novo produto contratado | Versionamento; não hospeda imagens dinâmicas nem executa backend do sistema | Não altera as cotas Firebase |
| Functions, Storage, Vercel, Cloudinary | Não utilizados | Nenhuma contratação | Removidos do funcionamento obrigatório | Não aplicável |

Os planos consultados não são períodos de avaliação e não requerem crédito promocional. Os termos Firebase abrangem uso profissional/organizacional; não foi encontrada restrição de Spark a projetos pessoais na documentação consultada. A instituição permanece responsável pelos termos aplicáveis, autorização da conta e tratamento dos dados. Não é possível prometer que fornecedores manterão condições eternamente: reconfira cotas antes de cada edição. Não vincule Cloud Billing, pois essa vinculação altera o plano para Blaze.

## Modelagem e segurança

Estrutura anterior preservada:

```text
usuarios/{uid}
predios/{id}, cursos/{id}, turnos/{id}
categorias/{categoriaId}
equipes/{equipeId}
votos/{edicao}/{uid}/{categoriaId}
configuracoes/{edicao}/associacoes/{predio}/{categoria}
```

Acréscimos:

```text
configuracoes/mostra/edicaoId
configuracoes/{edicao}/categoriasPorCursoTurno/{curso}_{turno} = categoriaId
configuracoes/{edicao}/votacao
imagens/{equipeId}/{conteudo,atualizadoEm}
```

Novas categorias usam `{edicao}_{curso}_{turno}`. Identificadores legados são reaproveitados. O índice curso/turno é fixado antes dos votos, não pode ser apagado nem redirecionado pelo navegador e deve apontar à categoria autorizada. Só essa categoria pode receber votos. Isso evita que duas categorias do mesmo curso/turno deem votos adicionais. Prédio não integra a chave da categoria.

As regras negam acesso por padrão. Cada domínio possui permissões próprias. Nenhuma regra geral concede escrita ou leitura irrestrita. Usuários só criam o próprio perfil público, com UID e e-mail do token, campos permitidos e horário do servidor. Perfis existentes são imutáveis pelo cliente, incluindo o próprio administrador; concessão de perfil docente e administração de identidades continuam no Console pelo operador autorizado. Usuário inativo não pode votar nem ler os dados gerais. Administrador existente continua autorizado pelo perfil do banco, sem claims extras.

Novos votos exigem perfil público com e-mail confirmado ou professor ativo, UID igual a `auth.uid`, edição ativa, categoria/equipe ativas e compatíveis, curso/turno/prédio ativos e associação autorizada. Perfil e campos de organização são comparados aos registros oficiais. `registradoEm` precisa ser exatamente `now`; o cliente usa `{ ".sv": "timestamp" }`, resolvido pelo Firebase. O relógio do celular somente orienta a interface.

Um PUT só pode criar um voto inexistente; alterações, substituições e exclusões são negadas, inclusive por administrador no SDK/REST. Requisições concorrentes são serializadas pelas regras no servidor: uma vence, as outras não sobrescrevem. Em reenvio ou resposta perdida, o serviço consulta o registro original; só retorna sucesso se a equipe gravada for a mesma. Nunca confirma outra escolha silenciosamente. Se a consulta também falhar, não declara sucesso: a próxima tentativa ou recarga recupera o estado oficial.

Registros históricos em `auditoria` continuam protegidos e legíveis somente pela administração. A antiga geração automática de auditoria nas Functions foi removida; novas operações não possuem uma trilha independente produzida por backend. Se a instituição exigir esse recurso adicional, a solução atual não o entrega.

Os votos completos da edição são legíveis somente pelo administrador ativo; cada votante lê apenas seu próprio conjunto. Rankings persistidos, resumos e contadores não aceitam escritas de cliente e não são fonte de resultados. A segurança não depende de botões desabilitados, TypeScript, localStorage, CORS aberto ou proxies.

**Política conservadora de equipes:** nunca excluir definitivamente pelo cliente; arquivar somente com votação fechada e sem qualquer voto na edição. Após o primeiro voto da edição, regras bloqueiam cadastro de novas equipes, mudança de prédio/categoria/participação e alteração de associações, inclusive após pausar ou mudar o período. Nome, descrição e fotografia seguem editáveis. Categorias existentes não são reescritas pelo cliente. Essa restrição é mais forte que uma consulta de existência de votos por equipe e evita uma varredura não verificável pelo navegador.

O preparador de migração não acessa a rede. Produz patch aditivo a partir de backup local, recusa ambiguidades/inconsistências e não sobrescreve índices existentes. Uma configuração legada sem configuração nova é copiada como pausada e não confirmada. Não há migração automática de produção. O teste integrado aplica o patch numa cópia sintética legada no emulador e verifica que o voto original continua intacto e um novo professor pode votar após abertura autorizada.

Contas múltiplas ainda permitem múltiplos UIDs: **um UID por categoria não prova uma pessoa física por categoria**. Google facilita confirmação de e-mail sem usar a cota de mensagens de confirmação; seu provedor precisa ser habilitado no Console. O fluxo real OAuth Google e a entrega de e-mail de produção não foram homologados no emulador. Evite cadastrar centenas de contas de e-mail/senha no mesmo IP da mostra devido ao limite de criação. Não há SMS ou autenticação anônima definitiva.

## Ranking e conexões

O dashboard possui um listener dos votos da edição, encerrado ao desmontar. Organização possui listeners compartilhados no provedor administrativo; vários caminhos da mesma instância SDK compartilham a conexão. Ao encerrar o último listener, a aplicação chama `goOffline`; ao abrir o primeiro, `goOnline`. Visitantes usam Auth e fetch REST pontual para perfil, organização, metadados, imagens sob demanda e votos. Não há streaming REST, polling de banco nem uso de `get()` do SDK para simular desconexão.

Consultas GET possuem timeout de 20 s, deduplicação de requisições concorrentes e cache em memória por UID/caminho por 60 s. Escritas invalidam os caminhos afetados. Tentativas são controladas pela ação do usuário; não há repetição automática ilimitada. Um perfil/configuração alterado em outra sessão exige recarga do visitante; as regras aplicam imediatamente a condição real no servidor. Os metadados são baixados uma vez por sessão em conjuntos pequenos; a filtragem por prédio/curso/turno é local. Não foram acrescentados índices denormalizados complexos de metadados: para catálogos grandes, revisar essa opção antes de ampliar o uso.

O SDK administrativo recebe deltas do banco, evitando baixar toda a edição por polling. O cálculo local memoizado percorre o snapshot autorizado a cada atualização (custo O(votos)); não é uma agregação incremental de CPU. Para o teto operacional estimado de seis mil votos, essa simplicidade evita contadores concorrentes e favorece reprodução/auditoria. Pessoas são distintas por UID total e por prédio; um UID pode aparecer em mais de um prédio sem duplicar o total geral. Votos ficam separados em público e professores; contagens por curso/turno e equipe vêm das respectivas categorias. Percentuais, posições e empates consideram a categoria inteira mesmo com filtro de prédio. CSV usa o mesmo resumo, separa perfis e neutraliza fórmulas em células, sem dados pessoais. A contagem simples é explicitamente provisória, pois não foi definido peso docente.

O ensaio de navegador verificou ausência de WebSockets RTDB e de long polling para o visitante. WebSockets do Vite em desenvolvimento não são conexões ao RTDB. Isso não comprova número de conexões de produção em larga escala: REST também usa conexões transitórias e sofre limites. Há necessidade de ensaio e acompanhamento da aba Usage real antes da abertura da mostra.

## Fotografias: decisão e comparação

| Opção | Cadastro e qualidade | Segurança | Armazenamento/tráfego | Dependências e configuração |
| --- | --- | --- | --- | --- |
| RTDB comprimido — escolhido | Dinâmico pelo formulário; até 1200 px no maior lado, foto grande nos cards | Escrita apenas de administrador ativo; campos e tamanho verificados nas regras | Base64 acrescenta cerca de 33%; compartilha 1 GB/10 GB do Spark | Nenhum serviço adicional; adequada ao envelope estimado abaixo |
| Cloudinary Free — não adotado | Upload dinâmico e CDN; plano anuncia 25 créditos mensais e sem cartão | Upload assinado requer assinatura protegida por backend; preset unsigned pode ser acionado por quem conhecer o nome | Créditos compartilhados entre capacidades do serviço; exigiria monitoramento próprio | Nova conta/serviço e mecanismo confiável para autorizar uploads; não foi configurado nem homologado para a instituição |
| Arquivos no Hosting — contingência | Boa qualidade/CDN, porém cada foto requer nova publicação | Sem credenciais de publicação no navegador | Cotas próprias do Hosting | Operador publica assets; não equivale ao cadastro dinâmico solicitado |

Referências Cloudinary: [preços](https://cloudinary.com/pricing), [uploads e segurança de presets](https://cloudinary.com/documentation/upload_images), [assinaturas no cliente/backend](https://cloudinary.com/documentation/client_side_uploading). A documentação alerta que o preset unsigned pode ser usado por qualquer cliente que conheça o nome. Por isso não foi colocado no frontend como autorização administrativa.

Entrada aceita JPG/PNG/WebP até 5 MB e recusa imagens acima de 40 megapixels. O navegador redimensiona proporcionalmente, tenta WebP/JPEG com qualidades decrescentes e recusa conteúdo que não caiba em aproximadamente 200 KiB; não reduz silenciosamente a foto a uma miniatura. O máximo de 273091 caracteres Base64 é aplicado pelo banco. Originais não são enviados. `equipes/fotoUrl` guarda referência curta `rtdb:{id}`; URLs HTTPS legadas continuam legíveis, embora arquivos antigos em Storage possam estar indisponíveis no Spark e precisem ser selecionados novamente pelo administrador.

Fotos são consultadas separadamente por ID quando o card se aproxima da área visível (`IntersectionObserver`), com cache, lazy loading, estado de carregamento e fallback. Uploads são exclusivos de administradores. As regras validam prefixo/tamanho, não decodificam os pixels nem fazem antivírus; a validação de resolução/compressão é do formulário de um operador autorizado. Uma foto enviada antes de falhar o cadastro pode deixar um nó órfão limitado ao mesmo teto; limpeza exige operador no Console após conferir referências, nunca liberação de upload público. Troca de imagem invalida cache e a revisão do card atualiza a foto.

## Capacidade estimada — não é teste de carga

Hipóteses explícitas: 30 equipes no catálogo; seis categorias; até seis votos/visitante; metadados e chamadas de voto somam cerca de 120 KB/visitante; 12 fotos consultadas/visitante, média 120 KiB binários, aproximadamente 160 KiB em Base64 cada; margem de 25% sobre payload para protocolo/releituras. Hosting estimado em 250 KB por primeira visita (bundle comprimido e assets, sem fotos dinâmicas). Valores arredondados, unidades decimais para tráfego; consumo real pode superar as hipóteses.

| Visitantes totais no dia | Votos no máximo | Novos votos armazenados (~0,6 KB/voto) | RTDB estimado com fotos e margem | Hosting estimado |
| --- | --- | --- | --- | --- |
| 100 | 600 | 0,36 MB | 261 MB | 25 MB |
| 300 | 1800 | 1,08 MB | 782 MB | 75 MB |
| 500 | 3000 | 1,80 MB | 1304 MB | 125 MB |
| 1000 | 6000 | 3,60 MB | 2608 MB | 250 MB |

Trinta fotografias no teto de 200 KiB ocupam aproximadamente 8,2 MB em Base64; somadas a seis mil votos, metadados e usuários, a previsão continua muito abaixo de 1 GB, antes de históricos/backups e uploads órfãos. Contudo, no pior caso de mil visitantes baixando todas as 30 fotos no teto, só imagens consomem cerca de 8,2 GB; com margem de 25% excedem 10 GB. Nesse cenário, a solução **não atende com folga** e precisa de menor peso médio, menor número de fotos vistas/releituras ou contingência estática no Hosting, que também tem cotas. Não existe garantia para catálogos/visitação arbitrários.

Total diário, simultaneidade de usuários e conexões são medidas diferentes. Mil visitantes distribuídos ao longo do dia não significam mil conexões persistentes. Um painel administrativo deve manter cerca de uma conexão SDK, enquanto visitantes não mantêm streaming RTDB. Uma abertura de página pode disparar várias consultas REST em paralelo; se 100, 300, 500 ou 1000 pessoas abrirem ao mesmo tempo, não há evidência de que Spark aceite o pico. Nenhuma dessas quatro simultaneidades foi homologada. Além de conexões, considerar criação de contas no mesmo IP, verificação de e-mail, cotas mensais já consumidas e sinal de internet da escola.

Estratégia operacional: ensaio com demanda representativa, monitoramento de Usage, evitar várias abas de dashboard, preparar contas antes da entrada ou habilitar Google, diminuir fotos excessivas e suspender votação de forma explícita diante de indisponibilidade. Nenhuma contratação ou projeto extra é alternativa automática.

## Testes, builds e limitações da validação

- Frontend: 26 testes aprovados, abrangendo sessão/login, etapas públicas, QR Codes, accordion, modal, estado vazio, filtros, categoria, CSV, empates, agregação dos votos originais e recuperação após resposta perdida/concorrente.
- Security Rules: 9 testes aprovados na suíte executada de fato no Emulator Suite, com Authentication e chamadas REST fora da interface; testa permissões administrativas, autocadastro, privacidade, voto válido/duplicado/alterado/excluído, 12 envios simultâneos, equipe inexistente/inativa, categoria/relação incompatível, período inválido, perfil/UID/horário adulterados, campos extras, imagem inválida/excessiva e bloqueio de estrutura depois dos votos.
- Migração: 2 testes locais aprovados de patch aditivo, idempotência, conflitos e ausência de mutação; caso adicional integrado no emulador preserva histórico legado.
- Navegador real: Microsoft Edge headless com emuladores. Testados login administrativo, dashboard vazio, dois QR Codes, formulário, compressão real 1600×900 → 1200×675, foto grande, substituição de fotografia, edição, arquivamento seguro, associação de curso/turno/prédio, controle da votação, login público com contexto de prédio, cancelamento/confirmação, progresso após reload, ranking e download CSV. Verificação de overflow público em 320/360/375/390/430/1280 px e administrativo em 320/360/390/1280 px; capturas locais revisadas de celular e desktop.
- Rede do visitante: sem WebSockets ou long polling ao RTDB; somente JSON pontual. Nenhuma chamada Functions/Storage nos fluxos executados. Não houve medição de pico no Firebase de produção.
- TypeScript e build frontend aprovados. O Vite informa chunk inicial acima de 500 kB sem compressão; o painel continua separado em chunk. Lint executado: sem erros, com advertências de padrões React documentadas no resultado do comando. `npm audit`: zero vulnerabilidades.
- Não executados: deploy Firebase, migração/alteração de produção, login com credenciais reais da conta administrativa, OAuth Google real, entrega real de e-mail, testes em aparelho físico ou vários motores, carga real de 100–1000 visitantes e validação do domínio publicado. A evidência do emulador não substitui essas etapas.

Durante o desenvolvimento, testes detectaram uma validação de prédio no nível incorreto do voto e uma transição de carregamento do perfil; ambas foram corrigidas e as suítes pertinentes foram reexecutadas. Falhas transitórias da automação de navegador (servidor Vite já em uso e seleção inicial de prédio) foram ajustadas sem encerrar o servidor do usuário. Não há falha funcional conhecida omitida como teste aprovado.

## Configuração e publicação

O [README](../README.md) contém a sequência completa para PowerShell: executar localmente, preservar ambiente, habilitar provedores/domínios no Console, fazer backup, preparar/revisar/testar patch, aplicar migração somente quando autorizada e publicar regras + Hosting. Os comandos de produção foram preparados, mas não executados. As regras só terão efeito no projeto real depois de `firebase.cmd deploy --only database,hosting --project mostratec-d6243` na etapa operacional autorizada.

Não distribuir QR Codes como publicados antes de confirmar o endereço após deploy. IDs de prédios conferidos no arquivo inicial: `mecatronica`, `automotiva`; o banco de produção não foi lido para verificá-los. As quatro etapas públicas (login, prédio, turno/curso, equipes) e três seções administrativas (Dashboard, Equipes, Cursos) foram mantidas. Não há gerenciamento de eventos na interface. A edição continua sendo um identificador interno compatível com os registros anteriores.

## Arquivos e Git

A lista completa de arquivos e os hashes constam no histórico da branch `develop`. Os commits separam implementação, validação e documentação. O envio remoto e o hash final são informados na entrega da conversa, após confirmação por Git; o relatório não antecipa uma publicação que ainda não ocorreu.

Arquivos centrais: `database.rules.json`, `firebase.json`, `.gitignore`, `frontend/.env.example`, `frontend/package.json`/lock, `frontend/src/{servicos,contratos,autenticacao,organizacao,ranking,administrativo,componentes,votacao,tipos,testes}`, `scripts/preparar-migracao.mjs`, `testes/{emuladores.test,migracao.test,navegador}.mjs`, README e este relatório. Removidos os fontes e manifests/lock de Functions, `storage.rules`, `vercel.json` e testes antigos vinculados às funções. A lista por arquivo está abaixo.

| Situação | Arquivo |
| --- | --- |
| Modificado | `.gitignore` |
| Modificado | `README.md` |
| Modificado | `database.rules.json` |
| Modificado | `documentacao/entrega.md` |
| Modificado | `firebase.json` |
| Modificado | `frontend/.env.example` |
| Modificado | `frontend/README.md` |
| Modificado | `frontend/package-lock.json` |
| Modificado | `frontend/package.json` |
| Modificado | `frontend/src/App.tsx` |
| Modificado | `frontend/src/administrativo/Cursos.tsx` |
| Modificado | `frontend/src/administrativo/Dashboard.tsx` |
| Modificado | `frontend/src/administrativo/Equipes.tsx` |
| Modificado | `frontend/src/autenticacao/Login.tsx` |
| Modificado | `frontend/src/autenticacao/Sessao.tsx` |
| Modificado | `frontend/src/componentes/Interface.tsx` |
| Modificado | `frontend/src/configuracoes/firebase.ts` |
| Criado | `frontend/src/contratos/mostra.ts` |
| Modificado | `frontend/src/organizacao/Mostra.tsx` |
| Modificado | `frontend/src/ranking/resultados.ts` |
| Modificado | `frontend/src/servicos/dados.ts` |
| Criado | `frontend/src/servicos/imagens.ts` |
| Criado | `frontend/src/servicos/operacoes.ts` |
| Criado | `frontend/src/servicos/rest.ts` |
| Modificado | `frontend/src/testes/interface.test.tsx` |
| Criado | `frontend/src/testes/operacoes.test.ts` |
| Modificado | `frontend/src/testes/resultados.test.ts` |
| Modificado | `frontend/src/tipos/votacao.ts` |
| Modificado | `frontend/src/votacao/FluxoVotacao.tsx` |
| Removido | `functions/package-lock.json` |
| Removido | `functions/package.json` |
| Removido | `functions/src/administracao.ts` |
| Removido | `functions/src/contratos/mostra.ts` |
| Removido | `functions/src/index.ts` |
| Removido | `functions/src/infraestrutura.ts` |
| Removido | `functions/src/ranking.ts` |
| Removido | `functions/src/votacao.ts` |
| Removido | `functions/tsconfig.json` |
| Criado | `scripts/preparar-migracao.mjs` |
| Removido | `storage.rules` |
| Removido | `testes/carga.mjs` |
| Modificado | `testes/emuladores.test.mjs` |
| Criado | `testes/migracao.test.mjs` |
| Criado | `testes/navegador.mjs` |
| Removido | `testes/votacao.test.mjs` |
| Removido | `vercel.json` |

## Commits desta entrega

- `5477322` — refactor: adapta aplicacao e regras ao Firebase Spark.
- `58e300b` — test: valida regras votacao e migracao em emuladores e navegador.
- `docs: documenta infraestrutura Spark e operacao sem custos` — relatório, fontes, custos, limitações e sequência PowerShell; hash final informado na entrega após o commit.

A publicação solicitada é o push de código para `origin/develop`. Deploy Firebase e migração do banco real permanecem etapas futuras, conforme a restrição expressa do pedido. O hash remoto é conferido após o push e informado na conversa, sem antecipar sucesso neste arquivo.

## Continuação — interface e votação (03/12/2026)

Consulte [Refinamento da interface e diagnóstico da votação](refinamento-interface-votacao.md) para o período vencido observado em produção, regras publicadas comparadas, Google simulado, capturas, testes e medidas finais. Este relatório anterior permanece como registro da refatoração Spark; o relatório de refinamento descreve a entrega atual e suas pendências.

## Correção do carregamento após login (03/12/2026)

Consulte [Correção do carregamento inicial](carregamento-inicial.md) para reprodução com sessão limpa, leitura inicial REST, recuperação sem F5, isolamento por época da sessão, testes e custo das consultas adicionais.
