# Correção do carregamento inicial — 03/12/2026

## Causa reproduzida

Na versão `f65d8cd`, os registros administrativos em tempo real iniciavam somente a importação do SDK e `onValue`, sem uma leitura inicial alternativa nem prazo para diagnosticar a ausência do primeiro snapshot. Se o transporte persistente não entregasse dados, equipes continuavam carregando e a configuração da mostra não terminava de inicializar.

Havia também um erro independente de apresentação: o registro de resultados ainda não habilitado tinha `carregando: false`, `dados: null`. O Dashboard interpretava isso como zero votos. O controle de votação apresentava a configuração padrão de planejamento antes de receber a configuração real, resultando em **Em preparação / Não definido**, embora houvesse período aberto no banco.

A reprodução foi realizada no Microsoft Edge com contexto anônimo novo, perfil administrativo, equipe e voto existentes, período aberto e cache vazio. Bloqueamos apenas WebSocket/long polling do RTDB e mantivemos os GETs REST autenticados disponíveis. A captura anterior reproduziu os sintomas relatados, incluindo o aviso de resultados sem confirmação. O painel não carregou os dados durante os 12,39 segundos de observação. Na conexão normal, a versão anterior carregou em 1,22 s.

Isso comprova a dependência incorreta do primeiro transporte e os valores padrão prematuros. **Não identifica retrospectivamente qual condição de rede, navegador ou importação ocorreu na sessão de produção do usuário.** Não há evidência para culpar Google OAuth, credenciais ou StrictMode como causa exclusiva do relato original.

Outra fragilidade corrigida: `useMemo` podia conservar a referência de um registro que tinha sido removido pela limpeza de sessão. O hook agora consulta a tabela compartilhada, que já garante identidade estável, obtendo o registro da época atual. A tabela antiga é removida antes de notificar seus assinantes. O teste de invalidação da mesma conta em StrictMode assegura que o hook retoma as consultas e não conserva os dados da sessão anterior.

## Correções

- `servicos/registros.ts`: inicia uma leitura REST autenticada junto ao listener, usando o cache existente. O primeiro snapshot invalida a revisão do GET anterior; uma resposta REST atrasada não pode sobrescrever dados mais recentes.
- O estado `recebido` diferencia um resultado vazio confirmado de uma consulta pendente ou não habilitada. Falhas preservam o último dado válido, sem apresentá-lo como sincronizado.
- Falhas de leitura transitórias permitem até três repetições, espaçadas em 1, 3 e 8 segundos. Recusas 401/403 não têm repetição automática. Sem conectividade informada pelo navegador, as repetições aguardam uma ação ou o evento de retorno da conexão.
- A ausência de primeiro snapshot por 10 segundos gera um estado de erro recuperável, sem deixar o componente carregando indefinidamente. Esse prazo diagnostica o transporte; não atrasa a consulta inicial.
- Um GET tardio não apaga uma falha já conhecida do listener. Dados obtidos via REST continuam visíveis e o estado da conexão permanece identificado.
- O evento `offline` marca os dados como desatualizados; `online` revalida os registros ativos e restabelece suas assinaturas. O SDK conserva seu mecanismo próprio de reconexão.
- A ação **Tentar novamente** renova consultas e substitui os listeners ativos, sem recarregar o documento. Também fica disponível quando o próprio perfil não pôde ser consultado.
- `servicos/dados.ts`: deixa de memorizar registros de uma época descartada. Continua usando `useSyncExternalStore`, callbacks estáveis e a tabela compartilhada.
- `servicos/rest.ts`: verifica a época da sessão antes e depois da requisição. Uma resposta de antes do logout é descartada mesmo quando o novo login usa o mesmo UID.
- `servicos/bancoTempoReal.ts`: encerramento idempotente e limpeza imediata do estado compartilhado de conexão quando termina a última assinatura.
- `organizacao/Mostra.tsx`: expõe disponibilidade e carregamento da configuração/equipes separadamente, além do estado desatualizado. Falha na edição deixa de ser tratada como carregamento interminável.
- `administrativo/ControleVotacao.tsx`: mostra carregamento ou indisponibilidade localizados até receber a configuração real. Não preenche situação/horários durante uma consulta pendente.
- `administrativo/Dashboard.tsx`: não mostra zeros ou rankings antes de receber os dados; separa falha, consulta pendente, ausência real e atualização. As métricas anteriores são conservadas durante uma interrupção.
- `administrativo/Equipes.tsx`: distingue lista ainda não carregada de uma lista realmente vazia.
- `App.tsx`: substitui o reload da recuperação de dados por uma ação de revalidação. O painel e a navegação continuam disponíveis durante consultas secundárias.

Não foram acrescentados polling, recarregamento automático ou atrasos artificiais para iniciar consultas. O debounce de desmontagem de 50 ms já existente foi preservado para compartilhar assinaturas no StrictMode. Os tempos novos são limites de diagnóstico e backoff de falhas.

Authentication, criação do perfil, inicialização Firebase e resolução da edição foram analisados. O fluxo normal continua: Authentication → perfil autorizado via REST → resolução da edição → consultas dependentes → dados reais → atualizações dos listeners. A leitura de equipes/categorias pode começar em paralelo; os resultados dependentes da edição permanecem explicitamente pendentes até a resolução.

## Testes

| Cenário | Resultado |
| --- | --- |
| Contexto anônimo, cache vazio, primeiro login administrativo | Equipe, voto, votante, ranking, situação Aberta e horários reais carregados |
| WebSocket/long polling bloqueados, REST disponível | Dados carregados automaticamente via REST; diagnóstico e nova tentativa disponíveis |
| Retorno do transporte após tentativa explícita | Consultas/assinaturas recuperadas sem F5 |
| Perda temporária de conexão | Últimas métricas preservadas e indicação de dados desatualizados |
| Retorno da conexão | Atualização remota recebida automaticamente; equipe inserida no emulador durante a interrupção passou a ser contabilizada |
| Logout → login público → logout → login administrativo | Dados corretos por perfil, sem herdar ranking administrativo no público |
| Restauração de sessão em outra aba | Dados reais carregados automaticamente |
| Consulta da edição retida por barreira de teste | Indicadores pendentes e controle em carregamento, sem planejamento/horários fictícios; Equipes continua navegável |
| Dashboard / Equipes / Organização | Conteúdo pré-existente correto após primeiro login e navegação |
| Google simulado por popup e criação de perfil | Suíte de navegador preservada e aprovada; OAuth real não executado |
| REST antigo depois de snapshot novo | Resposta antiga descartada |
| REST tardio depois de erro do listener | Dados conservados e erro de sincronização preservado |
| Same UID após invalidação / StrictMode | Nova época consultada; dados anteriores removidos |
| Repetições / permissões | Três repetições de rede no máximo; nenhuma automática para 401/403 |
| Listeners compartilhados / tentativa manual | Uma assinatura por registro; assinatura anterior cancelada antes da substituição |
| Ausência de reload no carregamento | Uma requisição de documento por página testada; mudanças de rota não contadas como recarregamento |

- Frontend: **54 testes aprovados**, 8 arquivos.
- Regras de segurança e migração: **12 verificações aprovadas**, zero ignoradas. Persistência, concorrência, duplicidade, imutabilidade e privacidade mantidas.
- TypeScript e build: aprovados (`tsc -b && vite build`).
- Lint: código de saída 0, os mesmos **7 avisos** de Fast Refresh/setState em efeitos; nenhum aviso adicional mantido nesta correção.
- npm audit: **zero vulnerabilidades**.
- Fluxo de navegador anterior: login, Google simulado, fotos, edição, voto persistido, reload para conferir persistência, ranking, CSV, QR Codes e responsividade aprovados. O reload desse teste é uma verificação de persistência, não uma etapa necessária ao login.

## Medições e custo da correção

| Medida local | Antes | Depois |
| --- | --- | --- |
| Login administrativo normal, clique até dados completos | 1.220 ms | 1.129 ms |
| Autenticação / painel visível na mesma rodada | 970 ms | 924 ms |
| Login com canal persistente bloqueado | Não carregou em 12.391 ms | Dados corretos em 423 ms |
| Autenticação / painel visível com canal bloqueado | 219 ms | 200 ms |
| Assinaturas administrativas de dados | 4 | 4 |
| WebSockets administrativos em conexão normal | 1 | 1 |
| Reassinaturas durante 9 navegações no benchmark | 0 | 0 |
| GETs RTDB no início do benchmark | 5 | 9 |
| GETs RTDB adicionais nas 9 navegações | 0 | 0 |
| Navegação, mediana do benchmark | 31,4 ms | 31,5 ms |
| JS inicial no build normal | aproximadamente 396,00 kB | 398,30 kB (gzip 125,68 kB) |

As quatro leituras REST adicionais são a obtenção inicial autenticada de categorias, equipes, configuração e votos. Elas não se repetem na navegação; não há duplicação de consumidores por componente. O listener continua necessário para alterações posteriores. Existe ainda a observação local de `.info/connected`, compartilhada e separada das quatro assinaturas de dados.

O acréscimo de JavaScript inicial é de aproximadamente 2,3 kB (0,6%); nenhuma dependência foi adicionada. A importação do banco em tempo real e dos QR Codes continua dinâmica. A maior diferença é a recuperação sob falha do transporte; medições locais isoladas não demonstram melhoria garantida de velocidade em produção. Os números dependem do cache, CPU e emuladores.

O benchmark com três contextos novos registrou login em 231/193/195 ms e autenticação/dados em 1001/267/262 ms. Há dados de teste vazios nesse benchmark; a suíte específica de inicialização usa dados previamente preenchidos e comprova o conteúdo, além de medir tempo.

## Evidências e reprodução

Arquivos locais ignorados pelo Git:

- `test-results/inicializacao-antes.json`, `inicializacao-depois.json`: resultados do cenário normal e com transporte bloqueado.
- `test-results/inicializacao-normal-antes.png`, `inicializacao-normal-depois.png`.
- `test-results/inicializacao-sem-stream-antes.png`, `inicializacao-sem-stream-depois.png`: capturas comparadas visualmente.
- `test-results/inicializacao-edicao-atrasada.png`: ausência de padrões falsos durante consulta lenta.
- `test-results/inicializacao-producao.json`: benchmark de navegação e assinaturas.
- Logs: `testes-inicializacao-unitarios.log`, `regras-sincronizacao.log`, `navegador-sincronizacao.log`, `inicializacao-depois.log`, `build-sincronizacao.log`, `lint-sincronizacao.log`, `audit-sincronizacao.json`.

Execute na raiz com Node e Java 21 no PATH:

```powershell
npm.cmd test --prefix frontend
npm.cmd run build --prefix frontend
npm.cmd run lint --prefix frontend
npm.cmd audit --prefix frontend
$env:ETAPA_INICIALIZACAO = 'depois'
& "$env:APPDATA\npm\firebase.cmd" emulators:exec --only auth,database --project demo-amostratec-test 'node testes/inicializacao.mjs'
$env:MODO_NAVEGADOR = 'producao'
& "$env:APPDATA\npm\firebase.cmd" emulators:exec --only auth,database --project demo-amostratec-test 'node testes/navegador.mjs'
& "$env:APPDATA\npm\firebase.cmd" emulators:exec --only auth,database --project demo-amostratec-test 'node --test testes/emuladores.test.mjs testes/migracao.test.mjs'
$env:MODO_MEDICAO = 'producao'
$env:MEDICAO = 'inicializacao'
& "$env:APPDATA\npm\firebase.cmd" emulators:exec --only auth,database --project demo-amostratec-test 'node testes/desempenho.mjs'
```

Para reproduzir a observação anterior, use o código de `f65d8cd` em uma cópia isolada e o teste `inicializacao.mjs` desta entrega com `ETAPA_INICIALIZACAO=antes`. Não descarte o diretório de trabalho para realizar essa comparação. A opção `antes` registra a falha esperada sem executar os cenários posteriores de recuperação.

## Escopo e arquivos

Modificados: `frontend/src/App.tsx`, `administrativo/{ControleVotacao,Dashboard,Equipes}.tsx`, `organizacao/Mostra.tsx`, `servicos/{dados,registros,rest,bancoTempoReal}.ts`, `testes/{cache,interface,registros}.test.*`.

Criados: `frontend/src/testes/sincronizacao.test.tsx`, `testes/inicializacao.mjs` e este relatório. O relatório geral contém um vínculo para esta correção.

Não havia alterações locais pendentes ao iniciar esta tarefa. A identidade visual e os fluxos anteriores foram preservados. `database.rules.json`, dependências, `.env.local` e dados de produção não foram alterados. Nenhuma regra de negócio de cadastro de equipes foi modificada. Toda preparação de equipes e votos ocorreu no projeto **demo**, nos emuladores locais. Sem Functions, Storage, serviços pagos ou deploy.

Os commits desta correção e o hash remoto confirmado são informados na entrega da conversa. Publicação restrita a `origin/develop`, sem force push ou alteração de main.

Commits da correção:

- `b123d49` — fix: sincroniza dados desde o primeiro login sem recarregar.
- `e3766f7` — test: cobre primeiro login conexao lenta e isolamento de sessao.
- O commit de documentação registra o relatório e seu vínculo no histórico de entregas. O hash final é confirmado remotamente e informado na conversa após o push.
