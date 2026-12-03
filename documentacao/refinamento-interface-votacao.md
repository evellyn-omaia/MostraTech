# Refinamento da interface e diagnóstico da votação — 03/12/2026

## Resultado e limites

A implementação preserva as alterações locais encontradas sobre `f7abfc6`, o Firebase Spark, o armazenamento de fotografias comprimidas no Realtime Database e as quatro etapas públicas e três seções administrativas. Nenhum dado, regra ou aplicação foi publicado no Firebase nesta tarefa. `.env.local` foi preservado. Não foram instaladas dependências nem utilizados serviços pagos.

O registro de votos foi comprovado nos emuladores de Authentication e Realtime Database, por REST e pelo build no Microsoft Edge, incluindo primeiro login Google **simulado** por popup. OAuth Google real em produção não foi testado.

**Pendência visual:** não foi possível obter um arquivo oficial autorizado da marca SENAI-RS. Os sites oficiais bloquearam as consultas automatizadas. O componente está preparado para `frontend/public/marca/senai-oficial.svg`; enquanto não houver esse arquivo, mostra apenas AmostraTec. O favicon é um desenho próprio da letra A. Não há texto ou desenho simulando a marca SENAI.

## Diagnóstico da produção, somente leitura

As regras publicadas em `mostratec-d6243` foram lidas com o CLI e comparadas como JSON às regras locais: **iguais**. Não há necessidade demonstrada de modificar ou republicar Security Rules.

A configuração lida em 03/12/2026 tinha:

| Campo | Valor observado |
| --- | --- |
| Edição efetiva | `amostratec` (sem edição explícita e sem eventos legados) |
| Situação | `aberto` |
| Regras confirmadas | `true` |
| Início | 03/12/2026, **09:43**, America/Sao_Paulo |
| Encerramento | 03/12/2026, **09:45**, America/Sao_Paulo |
| Associação Mecatrônica / Mecatrônica / Tarde | `true` |
| Índice `mecatronica_tarde` | `amostratec_mecatronica_tarde` |

O período durou dois minutos e já estava vencido quando consultado. A condição `now <= .../votacao/fimVotacao` da regra `.write` em `votos/$edicao/$uid/$categoria` necessariamente recusa novas gravações após 09:45, mesmo com `situacao = aberto`. Esse bloqueio foi reproduzido com perfil público ativo, token Google simulado com e-mail verificado e associações válidas: GET autorizado, PUT recusado, nenhum voto criado. Alterando somente o fim no **emulador**, o PUT foi aceito e um GET posterior comprovou o timestamp numérico e a equipe persistida.

Esse diagnóstico comprova uma condição impeditiva na configuração consultada; não recupera o estado do banco ou o token no instante da requisição original relatada. Não foi usado o perfil pessoal do usuário, nem registrado voto artificial em produção. Não atribuímos a todos os 401 históricos uma causa que não foi observada.

A permissão de leitura do próprio voto não depende de votação aberta ou e-mail verificado: exige autenticação, perfil ativo e UID correspondente. A escrita tem as demais restrições. Portanto, é necessário conferir o **método HTTP**, não somente o caminho ou status.

Havia também um defeito no tratamento do erro: o GET de recuperação dentro do `catch` podia substituir a falha original do PUT. Agora o erro original é preservado; a recuperação só confirma sucesso quando encontra a mesma equipe gravada. Uma equipe diferente produz conflito de categoria concluída. Não há reenvio automático de PUT recusado.

Não havia captura da requisição 400 original ou suas informações sanitizadas; sua origem permanece indeterminada. As execuções válidas do navegador não reproduziram esse erro. Os avisos COOP de `window.close`/`window.closed` não foram comprovados como causa do 401. Não foi inserido um cabeçalho permissivo ou alterado OAuth para mascará-los.

## Correção operacional no ambiente real

1. Entre com a conta administrativa e abra **Dashboard → Controle da votação**.
2. Confira a data da mostra, informe início e encerramento reais em **horário de São Paulo** e confirme as regras organizacionais.
3. Salve a situação adequada. Para abrir imediatamente, o horário atual precisa estar entre o início e o fim.
4. Atualize a página do visitante. Confira equipe, categoria e associação antes de registrar um voto real.

Isso é uma alteração de configuração operacional pelo administrador; não exige abrir permissões do banco. Nenhuma dessas alterações de produção foi executada pelo agente.

No Firebase Console, mantenha E-mail/senha e Google habilitados, e-mail de suporte definido e os domínios autorizados (`mostratec-d6243.web.app`, `mostratec-d6243.firebaseapp.com` e o domínio efetivamente usado). Esses ajustes de Authentication não foram modificados nem validados por OAuth real nesta tarefa.

Se houver uma alteração futura de regras revisada e autorizada, o comando específico é:

```powershell
& "$env:APPDATA\npm\firebase.cmd" deploy --only database --project mostratec-d6243
```

**Não é necessário executar esse comando para corrigir o período vencido observado.** Deploy do frontend também exige uma etapa operacional autorizada; esta entrega faz somente push de código para `origin/develop`.

## Alterações na aplicação

- Votação: lê equipe, categoria, perfil e configuração atual antes do PUT; apresenta mensagens específicas para conta sem autorização, e-mail não confirmado, janela encerrada e associação indisponível. As regras continuam sendo a autoridade final. O timestamp continua sendo `{ ".sv": "timestamp" }`.
- REST: diferencia GET/PUT por metadados sem token, URL ou UID; trata falta de conexão e token inválido/expirado. Usa o cabeçalho Date quando disponível para estimar o horário da interface; não substitui `now` do servidor nas regras e não garante sincronização exata do relógio do cliente.
- Login: card centralizado de 430 px, labels visíveis, ícones, mostrar/ocultar senha, identificação Google, separador e carregamento. Autenticação e cadastro existentes preservados. Não foram encontradas credenciais hardcoded no formulário; o preenchimento inicial continua vazio.
- Prédios: duas opções reais, ícones maiores, descrição curta, seta e card inteiro clicável.
- Turno e curso: accordion exclusivo, Tarde antes de Noite, destaque azul, sol/lua e cursos das associações cadastradas.
- Projetos: grade que se adapta ao número de equipes, fotografias 4:3 sem corte forçado, ampliação acessível, descrição e botão de largura completa. A escolha registrada recebe borda verde e confirmação textual; demais categorias continuam disponíveis. Nenhum ranking é exposto ao público.
- Confirmação: miniatura, projeto, curso/turno, aviso de irreversibilidade, botão Registrando voto..., erro recuperável e sucesso somente após aceitação do banco ou leitura de voto já persistido.
- Dashboard: controle compacto recolhível, indicação de período vencido mesmo com situação aberto, métricas sem zero durante carregamento e seis espaços de ranking derivados dos cursos cadastrados, por Tarde/Noite. Sem primeiro lugar para equipe com zero votos, inclusive no CSV. Pesos e empates preservados.
- Equipes: lista administrativa com miniaturas, descrição, prédio/curso/turno, situação e ações. Filtros preservados; formulário com três seleções na mesma linha no desktop, área de upload, preview, troca de imagem, validação e feedback de compressão.
- Organização: tabelas Curso/Tarde/Noite por prédio, cabeçalhos destacados e salvamento existente. QR Codes dentro de modal, biblioteca ainda sob demanda.
- Navegação: horizontal no desktop e inferior no celular. A revisão das capturas identificou e corrigiu o posicionamento intermediário da navegação no desktop.
- Acessibilidade: foco visível, alvos confortáveis, diálogo nativo com identificação única, Escape e retorno de foco na ampliação. Transições desativadas em preferência de movimento reduzido.
- UTF-8: título e descrição corrigidos; favicon próprio local.

## Testes e evidências

| Verificação | Resultado |
| --- | --- |
| Frontend / Vitest | **43 aprovados**, 7 arquivos |
| Regras reais + Authentication + migração | **12 aprovados**, nenhum ignorado |
| Google simulado via REST | Perfil público, e-mail verificado, período expirado recusado, voto válido persistido |
| Edge com build de produção | Login, cadastro, troca/compressão de foto, voto, reload, ranking, métricas e CSV aprovados |
| Google simulado via popup no Edge | Primeiro login cria perfil público e permite voto persistido; dashboard atualiza pessoas/votos |
| Concorrência | 12 PUTs simultâneos: somente um aceito |
| Duplicidade / alteração / exclusão | Recusadas; GET confirma voto original intacto |
| Resposta perdida / GET de recuperação falha | Testes unitários: recuperação da mesma equipe e preservação do erro original |
| Sessão inválida, perfil inativo, não verificado, equipe/associação errada, voto adulterado | Recusados no emulador |
| Responsividade | Sem overflow horizontal nas larguras 320–1280 px verificadas; Organização também em 1440 px |
| TypeScript | `tsc -b` aprovado pelo script de build |
| Build | Aprovado |
| Lint | Código de saída 0, **7 avisos** sobre exportações Fast Refresh e setState em efeitos; não ocultados |
| npm audit | **0 vulnerabilidades** (incluindo dependências de desenvolvimento) |
| OAuth Google real / teste de carga em produção | Não executados |
| Deploy de regras / Hosting | Não executado |

Comandos reproduzíveis a partir da raiz, com Node e Java 21 no PATH:

```powershell
npm.cmd test --prefix frontend
npm.cmd run build --prefix frontend
npm.cmd run lint --prefix frontend
npm.cmd audit --prefix frontend
& "$env:APPDATA\npm\firebase.cmd" emulators:exec --only auth,database --project demo-amostratec-test 'node --test testes/emuladores.test.mjs testes/migracao.test.mjs'
$env:MODO_NAVEGADOR = 'producao'
& "$env:APPDATA\npm\firebase.cmd" emulators:exec --only auth,database --project demo-amostratec-test 'node testes/navegador.mjs'
$env:MODO_MEDICAO = 'producao'
$env:MEDICAO = 'refinamento'
& "$env:APPDATA\npm\firebase.cmd" emulators:exec --only auth,database --project demo-amostratec-test 'node testes/desempenho.mjs'
```

Os testes do emulador usam somente projeto `demo-`, contas fictícias e fotografias sintéticas. Não são provas de autorização OAuth real, entrega real de e-mail ou desempenho em celulares físicos.

## Capturas e revisão visual

Capturas locais em `test-results/`, deliberadamente ignoradas pelo Git. Comparadas com as referências fornecidas: proporções do login, azul/branco, seleções, accordion, fotos grandes, lista compacta e seis rankings. A marca oficial permanece a diferença pendente, explicitamente indicada acima. Fotos e nomes das capturas são dados artificiais de teste.

- `login-desktop.png`, `login-mobile.png`
- `predios.png`, `turno-curso.png`
- `projetos-desktop.png`, `projetos-mobile.png`, `confirmacao-voto.png`, `voto-sucesso.png`
- `dashboard-desktop.png`, `dashboard-mobile.png`, `dashboard-vazio.png`
- `equipes-desktop.png`, `cadastro-equipe.png`
- `organizacao-desktop.png`, `organizacao-mobile.png`, `qr-codes.png`

O aviso vermelho de emulador nas capturas é inserido pelo Firebase Authentication em testes; não pertence à interface de produção. Resultados detalhados locais: `frontend-testes.log`, `regras-final.log`, `navegador-final.log`, `build-final.log`, `lint-final.log`, `audit.json`, `refinamento-producao.json`. Os snapshots de configuração e regras consultados não são versionados.

## Desempenho

| Medida | Otimização anterior preservada | Após refinamento |
| --- | --- | --- |
| JS inicial (build de teste) | 394.772 bytes | 396.181 bytes (+0,36%) |
| JS inicial (build normal final) | referência aproximada 394,8 kB | 396,00 kB; gzip 125,07 kB |
| Assinaturas administrativas de dados | 4 | 4 |
| Reassinaturas após 9 navegações | 0 | 0 |
| HTTPs RTDB no benchmark inicial | 5 | 5 |
| HTTPs RTDB adicionais nas 9 navegações | 0 | 0 |
| WebSockets públicos no fluxo testado | 0 | 0 |
| Mediana de navegação local | aproximadamente 31,7 ms | 31,4 ms |

Três rodadas finais: abertura do login em 239/184/228 ms; autenticação e dados em 980/238/327 ms. São medições locais no Edge e emuladores, sem controle de CPU/rede e sem promessa de velocidade em produção. Os tempos iniciais variam e não demonstram melhora do login em relação à medição anterior (185/168/147 ms).

A versão anterior à otimização tinha JS inicial de 522.188 bytes e nove assinaturas. O ganho estrutural foi preservado. QR Codes, banco em tempo real e agora operações de escrita carregam sob demanda; nenhuma biblioteca foi acrescentada. Fotos continuam carregadas sob demanda e cacheadas. A pré-validação do voto acrescenta uma consulta atual de configuração somente ao confirmar, necessária para evitar operar com configuração vencida.

## Arquivos e versionamento

O inventário e os hashes reais constam nos commits desta entrega. Os commits incluem a continuação das alterações locais da sessão anterior, preservadas. A publicação é para `origin/develop`, sem force push ou alteração de main. A confirmação do hash remoto é feita após o push e informada na conversa.

Arquivos modificados em relação ao início da continuação (incluem alterações locais preservadas):

- `README.md`
- `documentacao/entrega.md`
- `frontend/.env.example`
- `frontend/index.html`
- `frontend/public/favicon.svg`
- `frontend/public/marca/README.txt`
- `frontend/src/App.css`
- `frontend/src/App.tsx`
- `frontend/src/administrativo/Administracao.tsx`
- `frontend/src/administrativo/Cursos.tsx`
- `frontend/src/administrativo/Dashboard.tsx`
- `frontend/src/administrativo/Equipes.tsx`
- `frontend/src/autenticacao/Login.tsx`
- `frontend/src/autenticacao/Sessao.tsx`
- `frontend/src/componentes/Interface.tsx`
- `frontend/src/configuracoes/firebase.ts`
- `frontend/src/organizacao/Mostra.tsx`
- `frontend/src/ranking/resultados.ts`
- `frontend/src/servicos/dados.ts`
- `frontend/src/servicos/operacoes.ts`
- `frontend/src/servicos/rest.ts`
- `frontend/src/testes/interface.test.tsx`
- `frontend/src/testes/operacoes.test.ts`
- `frontend/src/testes/sessao.test.tsx`
- `frontend/src/votacao/FluxoVotacao.tsx`
- `testes/emuladores.test.mjs`
- `testes/navegador.mjs`

Arquivos criados / encontrados ainda não versionados e incorporados nesta entrega:

- `documentacao/refinamento-interface-votacao.md`
- `frontend/src/administrativo/CodigosPredios.tsx`
- `frontend/src/administrativo/ControleVotacao.tsx`
- `frontend/src/administrativo/Resultados.tsx`
- `frontend/src/administrativo/enderecoPublico.ts`
- `frontend/src/servicos/bancoTempoReal.ts`
- `frontend/src/servicos/registros.ts`
- `frontend/src/testes/bancoTempoReal.test.ts`
- `frontend/src/testes/cache.test.ts`
- `frontend/src/testes/registros.test.ts`
- `testes/desempenho.mjs`

Commits de implementação desta continuação:

- `379b9ca` — fix: valida periodo e preserva confirmacao real dos votos.
- `d75dcb3` — feat: refina interface publica e administracao da mostra.
- O commit de documentação reúne este relatório, o vínculo no relatório anterior e as instruções atualizadas. Seu hash final e a confirmação de push são informados na conversa após verificação remota.
