# AmostraTec

Sistema de votação da Mostra Técnica do SENAI. O público e os professores conhecem os projetos e registram uma escolha por curso e turno; a organização acompanha os resultados no painel administrativo.

Frontend estático em React, TypeScript, Vite e CSS, com Firebase Authentication e Realtime Database no **plano Spark (gratuito)**. A hospedagem prevista é o Vercel; Firebase Hosting estático permanece como alternativa. Não há Cloud Functions, Firebase Storage, tarefas agendadas, Blob, banco Vercel ou backend próprio: todas as garantias de integridade ficam nas Security Rules, usando o horário oficial do servidor (`now`). O orçamento de operação é R$ 0,00, respeitando as cotas do plano gratuito.

Esta pasta é a raiz da aplicação e do repositório Git. Execute os comandos abaixo a partir dela. Consulte `documentacao/correcoes-administrativas.txt` para o relatório técnico da adaptação ao Spark, limitações das Security Rules e sequência de implantação. A pasta `functions/` é um resíduo não utilizado da versão anterior (não referenciada pelo `firebase.json`).

## Funcionalidades

| Perfil | Recursos |
| --- | --- |
| Público | E-mail/senha ou Google, cadastro público, confirmação de e-mail, projetos por prédio/curso/turno, detalhes com fotografia, voto imutável e progresso individual |
| Professores | Identificados automaticamente pelo e-mail **verificado** do domínio exato `@docente.senai.br`; mesmo fluxo de votação, com votos separados no ranking (Júri dos Professores) |
| Administradores | Cadastro, edição, arquivamento e exclusão de equipes/fotos, organização dos cursos e turnos, controle de votação (agendamento, pausa/retomada, encerramento), gerenciamento de administradores, QR Codes, ranking em tempo real e exportação CSV |

O autocadastro concede somente o perfil derivado do token (público ou professor) e nunca o de administrador. Administradores existentes são autorizados pelo botão **Gerenciar administradores**: o futuro administrador cria a própria conta, confirma o e-mail e entra; um administrador ativo o autoriza. Administradores existentes nunca são rebaixados. Administradores não votam como administradores. A contagem é simples e separada por perfil; não há ponderação docente definida. Não existe botão ou operação de apagar votos pela aplicação.

## Fluxo de votação

Login → instruções → prédio → turno e curso → projetos → confirmação do voto → progresso → conclusão.

As instruções aparecem a cada novo login. O QR Code identifica o prédio e permite pular sua seleção após as instruções. Os botões **Voltar** preservam o contexto; somente voltar das instruções ao login encerra a sessão. Detalhes e confirmação são modais na mesma página.

Cada combinação válida de curso e turno com equipe elegível representa uma categoria, independentemente do prédio. O total é calculado dos dados reais, sem fixar seis votos. Categorias vazias não bloqueiam a conclusão. Um voto confirmado não pode ser alterado, repetido ou apagado pelo cliente; o progresso é recuperado após retornar à conta. Resultados ficam restritos aos administradores.

## Arquitetura e estrutura

O navegador autentica pelo SDK Firebase. Leituras iniciais e escritas usam REST autenticada, com validação pelas Security Rules; os dados compartilhados em tempo real reutilizam a conexão do SDK Realtime Database. O ranking é calculado dos votos oficiais no navegador administrativo. Fotos são comprimidas pelo formulário e armazenadas em `imagens/{equipeId}`, separadamente dos metadados das equipes.

```text
MostraTech/
├── frontend/
│   ├── public/                 # favicon e orientação da marca institucional
│   ├── src/
│   │   ├── administrativo/     # equipes, organização, ranking e QR Codes
│   │   ├── autenticacao/       # login e sessão
│   │   ├── componentes/        # marca, fotos, modais e navegação
│   │   ├── configuracoes/     # inicialização Firebase
│   │   ├── contratos/         # regras compartilhadas do domínio
│   │   ├── organizacao/       # provedor de dados da mostra
│   │   ├── ranking/           # contagem e CSV
│   │   ├── servicos/          # REST, cache, sincronização e imagens
│   │   ├── tipos/             # contratos TypeScript dos registros
│   │   ├── votacao/           # fluxo público e progresso
│   │   └── testes/            # Vitest e Testing Library
│   ├── .env.example
│   ├── vercel.json            # fallback SPA
│   └── package.json / package-lock.json
├── scripts/preparar-migracao.mjs
├── testes/                    # regras, migração, navegador e desempenho
├── documentacao/               # operação, configuração inicial e relatório
├── database.rules.json
└── firebase.json               # regras, emuladores e Hosting alternativo
```

## Instalação e execução local

Use **Node.js 24.x, a partir de 24.15**, e npm. A versão mínima considera também as ferramentas de teste, não apenas o Vite; está declarada em `frontend/package.json`.

```powershell
git clone https://github.com/evellyn-omaia/MostraTech.git
cd MostraTech
npm ci --prefix frontend

# Crie somente se o arquivo ainda não existir; preserve configurações locais.
if (!(Test-Path frontend/.env.local)) {
  Copy-Item frontend/.env.example frontend/.env.local
}
npm run dev --prefix frontend
```

Preencha o arquivo local com a configuração **web** do projeto Firebase existente. Não coloque chaves privadas ou credenciais de serviço no frontend. Abra o endereço informado pelo Vite.

| Variável | Conteúdo |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | Chave da configuração web Firebase |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` fornecido pelo Firebase |
| `VITE_FIREBASE_DATABASE_URL` | URL do Realtime Database existente |
| `VITE_FIREBASE_PROJECT_ID` | Identificador do projeto Firebase |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Campo da configuração web Firebase |
| `VITE_FIREBASE_APP_ID` | Campo da configuração web Firebase |
| `VITE_PUBLIC_APP_URL` | URL HTTPS definitiva do frontend para os QR Codes |
| `VITE_USE_EMULATORS` | `false` em qualquer publicação; `true` apenas nos testes locais isolados |

Variáveis `VITE_` entram no JavaScript público. API key web Firebase não substitui autenticação nem regras de acesso. `.env.local`, backups e credenciais administrativas não devem ser versionados.

## Build e verificação

```powershell
npm test --prefix frontend
npm run typecheck --prefix frontend
npm run lint --prefix frontend
npm audit --prefix frontend
npm run build --prefix frontend
node --test testes/producao.test.mjs
npm run preview --prefix frontend
```

O build gera `frontend/dist`. O build normal recusa `VITE_USE_EMULATORS=true`; não use `--mode benchmark` para publicar. Esse modo existe somente para testar builds locais contra o projeto `demo-amostratec-test`.

Para testes integrados, instale o Firebase CLI e disponibilize Java 21. O Edge deve estar instalado para os scripts de navegador.

```powershell
node --test testes/migracao.test.mjs
firebase emulators:exec --only auth,database --project demo-amostratec-test 'node --test --test-concurrency=1 testes/emuladores.test.mjs testes/professores.test.mjs testes/administracao.test.mjs'
$env:MODO_NAVEGADOR = 'producao'
firebase emulators:exec --only auth,database --project demo-amostratec-test 'node testes/navegador.mjs'
firebase emulators:exec --only auth,database --project demo-amostratec-test 'node testes/inicializacao.mjs'
$env:MODO_MEDICAO = 'producao'
firebase emulators:exec --only auth,database --project demo-amostratec-test 'node testes/desempenho.mjs'
```

Os testes integrados substituem apenas dados sintéticos do namespace demo. Nunca aponte esses scripts para a produção. Capturas, relatórios e builds de teste ficam em `test-results/`, ignorado pelo Git. A validação estática usa um servidor de teste local, sem criar serviços de produção.

## Publicação no Vercel

Nenhuma publicação é automática por script deste repositório. Após a revisão operacional:

1. Importe o repositório oficial no Vercel, usando o plano gratuito adequado à conta e ao uso institucional; não ative recursos pagos.
2. Configure **Production Branch: `main`**, em Settings → Git, e confira os valores abaixo.
3. Cadastre as oito variáveis da tabela em **Production**. Use os valores web do Firebase existente, `VITE_USE_EMULATORS=false` e o endereço estável planejado para `VITE_PUBLIC_APP_URL`. Não use `VERCEL_URL`, localhost ou o domínio de um deployment de preview como URL dos QR Codes.
4. Publique manualmente pelo painel do Vercel e confirme o domínio estável atribuído ao projeto. Não há domínio Vercel de produção registrado nesta documentação.
5. No Firebase Authentication → Settings → Authorized domains, acrescente o hostname público definitivo do Vercel, sem protocolo ou caminho. Mantenha Google e e-mail/senha habilitados e confira o e-mail de suporte do provedor Google.
6. Preserve `VITE_FIREBASE_AUTH_DOMAIN` conforme a configuração Firebase. Não o troque pelo domínio Vercel apenas porque o frontend mudou de hospedagem. O login usa popup Google, mantendo o handler do Firebase.
7. Confirme `VITE_PUBLIC_APP_URL` com o domínio definitivo e faça um **novo deploy** sempre que alterar variáveis de ambiente, pois elas são incorporadas ao build.
8. Homologue login Google real, cadastro/e-mail de confirmação, restauração de sessão, perfil administrativo e o percurso dos dois QR Codes no domínio final antes de distribuí-los.

| Configuração | Valor |
| --- | --- |
| Framework Preset | Vite |
| Root Directory | `frontend` |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Node.js Version | `24.x` (mínimo do projeto: 24.15) |
| Production Branch | `main` |

`frontend/vercel.json` aplica o fallback SPA a `/index.html`; os arquivos existentes são servidos antes do rewrite, preservando JS, CSS, favicon e imagens. A mesma configuração atende acessos diretos a `/admin`, `/categorias`, `/equipes` e URLs com `?predio=...`. Consulte as instruções oficiais para [Vite no Vercel](https://vercel.com/docs/frameworks/frontend/vite), [rewrites e precedência dos arquivos](https://vercel.com/docs/project-configuration/vercel-json), [versão do Node](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) e [Google no Firebase](https://firebase.google.com/docs/auth/web/google-signin).

### QR Codes e hospedagem alternativa

Os códigos são gerados somente com `VITE_PUBLIC_APP_URL` configurada e os IDs `automotiva` e `mecatronica`. A URL termina em `/?predio=ID`. Sem endereço definitivo, a administração orienta a configuração em vez de gerar links para um domínio fixo. Downloads são PNG. Ao manter domínio e IDs, os mesmos códigos continuam válidos; se o domínio mudar, é necessário redistribuir os códigos.

Para usar Firebase Hosting, configure a mesma variável com sua URL HTTPS estável, mantenha o build estático e revise `firebase.json`. A publicação manual, quando autorizada, pode separar os alvos:

```powershell
# Exige autenticação no CLI, projeto correto e autorização operacional.
firebase deploy --only database --project SEU_PROJETO_FIREBASE
firebase deploy --only hosting --project SEU_PROJETO_FIREBASE
```

Publicar o frontend no Vercel **não publica as regras do Firebase**. Não abra a votação antes de aplicar e homologar as regras revisadas no projeto correto. Nenhum desses comandos é executado automaticamente.

## Segurança e manutenção

- Regras negam acesso por padrão. Votantes leem apenas seus próprios votos; só administradores ativos consultam os votos da mostra e resultados.
- A escrita de um voto só cria um registro inexistente por usuário/categoria, durante o período autorizado. Identidade, perfil, e-mail confirmado quando necessário, equipe, categoria, associação e timestamp são validados no servidor.
- A votação tem um único controle global: horários de início e encerramento (America/Sao_Paulo) liberam e bloqueiam os votos automaticamente pelas regras; a pausa não altera o horário final; o encerramento é definitivo. Exclusão definitiva de equipe só antes do primeiro voto da edição; arquivamento fora do período efetivamente aberto, preservando votos.
- A criação de equipes em categorias já configuradas é permitida ao administrador durante a votação. Mover equipes existentes entre prédios ou categorias continua bloqueado após o primeiro voto; nome, descrição e foto permanecem editáveis. Associações entre prédios, cursos e turnos podem ser alteradas por administradores ativos a qualquer momento: desativar impede novos votos nas equipes daquela associação sem apagar equipes, fotografias ou votos.
- O administrador inicial é provisionado por operador autorizado. Professores são identificados pelas regras a partir do token (domínio exato e e-mail verificado). Novos administradores são promovidos por um administrador ativo, sem troca de senha ou de sessão; quem foi promovido pelo painel só atua com o e-mail autenticado verificado. Não há autoelevação. Os arquivos de exemplo não devem ser importados sobre dados existentes.
- Não há exclusão de votos ou resultados pela aplicação. A limpeza manual no Firebase Console exige conta autorizada do projeto, votação pausada, backup e revisão dos caminhos; preserve usuários, equipes, categorias e configurações. O Console usa privilégios do projeto, não as permissões do aplicativo.
- Antes de manutenção, exporte a raiz do Realtime Database pelo Console e guarde o backup protegido fora do Git. Não restaure a raiz sobre votos novos. [Guia técnico](documentacao/operacao.md) descreve migração aditiva, recuperação e limites.
- Use somente recursos institucionais autorizados para a marca. O ponto de integração existente é `frontend/public/marca/senai-oficial.svg`; a orientação da pasta foi preservada. Nenhum novo logo foi criado.

## Fluxo Git

`main` é a branch padrão e estável de produção; `develop` concentra o desenvolvimento. Valide em `develop`, revise a integração e atualize `main` preservando o histórico, sem force push. Alterar código no Git não autoriza implantação no Firebase ou no Vercel. Se a integração Git do Vercel for habilitada posteriormente, revise seus gatilhos de deploy antes de novos pushes.

O projeto não recebeu uma licença de distribuição nesta preparação. [Relatório de finalização](documentacao/finalizacao.txt) registra revisão, remoções, testes e pendências reais de publicação.
