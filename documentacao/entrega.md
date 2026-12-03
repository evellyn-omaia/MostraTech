# Revisão e simplificação do AmostraTec

## Problemas corrigidos

A implementação anterior bloqueava todo o painel quando não encontrava um evento, concentrava a aplicação em um App.tsx extenso, apresentava conteúdo promocional fora do modelo e exigia gerenciamento manual de categorias/eventos. O painel recebia entradas individuais de votos para calcular contagens. A proteção de edição e remoção precisava respeitar os votos originais, e a publicação estava preparada para Firebase Hosting.

Foram removidos da interface: cadastro/seleção de eventos, banners, frases promocionais, rodapé decorativo, passos numerados, ilustrações decorativas e formulário genérico de criação de categorias. O Firebase Hosting deixou de ser requisito de publicação. Não há novas seções administrativas além de Dashboard, Equipes e Cursos.

## Telas e comportamento

- Login: cartão compacto, cabeçalho azul, referência SENAI/AmostraTec, e-mail, senha, recuperação e estados de envio/erro. Logo oficial preparada por URL ou arquivo; nenhuma logo inventada.
- Prédios: somente Mecatrônica e Automotiva, opções verticais inteiramente clicáveis com ícone e seta.
- Turno/curso: somente Tarde e Noite, accordion exclusivo, cursos conforme associações reais e elegibilidade das equipes. Indicação de categoria já votada.
- Equipes: cards verticais com foto grande, nome, descrição e Votar; grade no desktop. Imagem indisponível recebe fallback. Modal cancelável aguarda o servidor e impede envio repetido. Progresso recuperado do Firebase.
- Dashboard: abre com banco sem evento/equipes/votos, mostra três zeros e navegação completa. Filtro por prédio; grupos Tarde/Noite; ranking por curso/turno, posições, empates, percentuais e barras. O filtro de prédio não recalcula a premiação oficial. CSV exporta as categorias completas, independente do filtro visual.
- Equipes administrativas: fotografia, nome, descrição, prédio, curso, turno, situação, busca e filtros. Formulário com seis campos (nome, descrição, fotografia, prédio, curso, turno). Categoria resolvida internamente. Remoção com confirmação; exclusão sem votos e arquivamento com votos. Equipe com votos não muda curso, turno ou prédio. Alterações na participação exigem votação pausada.
- Cursos: três registros existentes, associações por prédio/turno, contagens e equipes vinculadas. Controle da votação recolhido. Dois QR Codes gerados e baixados contextualmente, somente com domínio público HTTPS configurado.

## Arquitetura e arquivos

`App.tsx` agora compõe sessão, autorização, organização e experiência pública/administrativa. O painel administrativo é carregado sob demanda.

Criados:

- `frontend/src/autenticacao/{Login,Sessao}.tsx`.
- `frontend/src/organizacao/Mostra.tsx`.
- `frontend/src/votacao/FluxoVotacao.tsx`.
- `frontend/src/componentes/Interface.tsx` (marca, aviso, imagem e modal nativo).
- `frontend/src/administrativo/{Administracao,Dashboard,Equipes,Cursos}.tsx`.
- `frontend/src/ranking/resultados.ts` (agregação de resumos, classificação e CSV).
- `frontend/src/testes/`, `frontend/vitest.config.ts`.
- `functions/src/{infraestrutura,administracao,votacao,ranking}.ts`.
- `functions/src/contratos/mostra.ts`, compartilhado entre frontend/backend.
- `testes/emuladores.test.mjs`, `testes/carga.mjs`, `vercel.json`.

Modificados: App.tsx/App.css, serviços de dados, configuração Firebase (região e emuladores opcionais), `.env.example`, package.json/lock do frontend, índice das funções, testes de servidor, database.rules.json, firebase.json, README e este relatório. Tipos e registros básicos anteriores são preservados. Nenhuma alteração no `.env.local` foi necessária. As dependências existentes não foram rebaixadas, e o override `@grpc/grpc-js: 1.13.6` foi mantido.

## Edição interna e compatibilidade

A resolução está no contrato `resolverEdicao`, usado por um único provedor no frontend e um serviço no backend. Ordem: `configuracoes/mostra/edicaoId`, única chave legada em `eventos`, fallback `amostratec`. Não é necessário gravar um evento para usar o sistema. Se houver múltiplos eventos antigos, um operador precisa indicar a edição interna para evitar misturar históricos; o dashboard continua renderizado e a operação recebe aviso explícito.

`eventoId` permanece como identificador interno em categorias/equipes/votos para compatibilidade; ele não é escolhido pelo usuário. Novos horários ficam em `configuracoes/{edicao}/votacao`, com leitura compatível de horários legados. Categoria usa edição/curso/turno e não prédio. Associações criam automaticamente uma categoria determinística, reaproveitando um identificador legado quando existente.

Não houve acesso de escrita, migração, exclusão ou importação de dados no Firebase de produção.

## Votação, ranking e segurança

`votos/{edicao}/{uid}/{categoria}` permanece a fonte imutável. UID vem de Authentication; edição vem do servidor. Transação impede sobrescrita, reenvio da mesma equipe é idempotente e outra escolha é recusada. Validam-se perfil ativo, regras confirmadas, período do servidor, categoria/equipe ativas e associação válida. A janela de horário é verificada novamente no callback da transação. Administradores não votam enquanto sua elegibilidade estiver pendente.

Agregação usa 32 lotes determinados pelo UID em `agregacoes/{edicao}/{lote}`. A transação de cada lote mantém as identidades já processadas, contagens por equipe/perfil e pessoas únicas totais/por prédio. Reexecução de trigger não duplica contagem. A projeção `resumos/{edicao}/{lote}` não contém UIDs nem e-mails e usa revisão para não ser substituída por um resultado mais antigo. O painel ouve somente os resumos. O público não recebe rankings. Trigger tem retry; a reconciliação repõe contribuições a partir dos votos originais sem apagá-los.

Regras mantêm negação por padrão, usuários e votos privados, rankings/resumos somente para administradores ativos, nenhuma escrita de cliente nas operações críticas e nenhum acesso de cliente aos lotes internos. A leitura legada de `eventos` permanece apenas para compatibilidade, sem escrita do cliente.

Storage mantém a mesma estrutura de caminhos e regras de claims administrativas, MIME e tamanho de até 5 MB. `autorizarUpload` valida o administrador existente no banco e atualiza suas claims antes de renovar o token. Ao desativar administrador, um operador deve revogar também claims/tokens; Storage não consulta Realtime Database e o token anterior pode permanecer válido até expirar. Não houve publicação de regras nesta execução.

Modificações de organização/removação são recusadas enquanto o estado está aberto. O controle de configuração e as transações de voto não abrangem o mesmo nó: requisições já em andamento na pausa precisam ser drenadas antes de alterar a composição da mostra. Homologar esse procedimento operacional e a concorrência de edição em ambiente integrado antes de uso oficial. O banco original é consultado para proteger equipes com votos mesmo que a agregação esteja atrasada.

## Testes executados e limites

- Frontend: 21 testes aprovados em JSDOM, incluindo login compacto/erro, restauração da sessão, dois prédios, QR e carregamento assíncrono, accordion exclusivo, descrições visíveis, categoria já votada, confirmação aguardando o servidor, cancelamento, dashboard vazio sem evento, três seções, filtro preservando classificação, cadastro com categoria interna, CSV e empates.
- Servidor: 18 testes aprovados em banco simulado, incluindo ausência de eventos, compatibilidade legada, autenticação/perfis, idempotência, concorrência da mesma conta, UID/edição não controlados pelo cliente, janela do servidor, equipe inativa/incompatível, agregação sem dados pessoais, reconciliação, associações, exclusão/arquivamento e proteção de categoria após votos.
- Simulações com 100, 500 e 1.000 contas distintas passaram quanto às contagens no banco em memória. Não são testes de carga reais e não comprovam capacidade de infraestrutura.
- Suíte integrada Emulator Suite preparada e marcada SKIP nesta execução. Java não está disponível; regras, Authentication real, Functions implantadas e Storage não foram homologados em integração.
- Código para carga real com contas distintas preparado exclusivamente para emuladores, não executado.
- TypeScript e builds de frontend e Functions aprovados. Há aviso de bundle inicial maior que 500 kB; administração está separada em chunk.
- `npm audit` de frontend e Functions: zero vulnerabilidades.
- Linter tentou executar, mas o Windows Application Control bloqueia o binding nativo do oxlint. Não foi alterada nenhuma política do Windows.
- Conector de navegador indisponível (transporte encerrado). Não houve inspeção visual real nem medições de overflow em 320, 360, 375, 390 e 430 px. CSS foi preparado para essas larguras; testes JSDOM não validam layout. Modal usa dialog nativo; a abertura modal tem substituto apenas nos testes JSDOM, sem comprovar foco/layout de navegador real.

## Pendências externas e regras em definição

Fornecer a logo oficial; configurar endereço e variáveis na Vercel; autorizar o domínio no Authentication; publicar Functions/Rules separadamente; testar em emuladores/navegadores. Não criar outra conta administrativa. Cadastro público em escala, validação definitiva de e-mail e identificação de professores continuam pendentes: a arquitetura mantém o provedor Authentication e a separação de perfis sem autocadastro de privilégios.

Distribuição dos cursos, participação por turno, obrigatoriedade de voto/visita, pesos, alunos e administradores votantes, visibilidade pública, desempate, data e capacidade esperada dependem da organização. Contagem simples não deve ser tratada como regra ponderada homologada. Ausência dessas definições bloqueia somente a abertura oficial dos votos, não dashboard/cadastros/testes. Fotografias são validadas por tipo e tamanho e carregadas sob demanda; compressão automática ainda não foi adicionada. Uma pessoa com múltiplas contas não é impedida pela unicidade por UID.

## Publicação

Vercel configurada na raiz pelo `vercel.json`. Frontend em `frontend/dist`, fallback SPA; Firebase Hosting removido da configuração requerida. Deploy de funções/regras e configuração de variáveis são ações separadas documentadas no README. Nenhum deploy Vercel ou Firebase foi afirmado ou realizado.

Branch: `develop`. Fetch, revisão de diff, builds, testes e auditorias realizados antes dos commits. A confirmação do push e os hashes são fornecidos na entrega da conversa e pelo histórico Git.

Referências consultadas: [transações do Realtime Database](https://firebase.google.com/docs/database/admin/save-data) e [Vite na Vercel](https://vercel.com/docs/frameworks/frontend/vite).
