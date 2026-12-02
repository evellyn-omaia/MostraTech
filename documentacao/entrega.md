# Relatório técnico da implementação

## Funcionalidades e telas

- Login por Firebase Authentication, recuperação de senha, restauração da sessão, saída e bloqueio de conta sem perfil ativo.
- Quatro etapas/páginas: identificação, prédios, accordion de turno/curso e projetos. QR preserva evento/prédio na query durante o login.
- Cards de projetos com fotografias grandes, descrição, confirmação cancelável e bloqueio visual de categoria já votada. Progresso persistido a partir dos votos reais.
- Administração: dashboard com equipes, pessoas únicas e votos; ranking em tempo real por categoria; empates e percentuais; busca, criação, edição e arquivamento de equipes; upload e prévia de foto.
- Configuração de associações de prédios e categorias, horários, estado do evento e confirmação de regras. Evento pode ser criado em planejamento.
- CSV com BOM, separador ponto e vírgula, campos escapados e proteção contra fórmulas. Contagem por perfil, categoria, posição compartilhada em empate, percentuais e horário São Paulo. Sem e-mails.
- Endereços por prédio prontos para conversão em QR. Geração gráfica e impressão de QR ainda não implementadas.

## Arquitetura e arquivos

Tipos existentes e dependências do frontend preservados. `@grpc/grpc-js` permanece fixado em 1.13.6 no frontend; não foi rebaixado. Firebase Admin inclui dependência transitiva de Firestore, mas a aplicação não importa nem utiliza Firestore.

- `frontend/src/App.tsx`: fluxo autenticado, páginas públicas e painel administrativo.
- `frontend/src/servicos/dados.ts`: listeners com limpeza, chamada de funções e mensagens de erro.
- `frontend/src/App.css` e `index.css`: identidade azul e adaptação mobile/desktop.
- `frontend/src/configuracoes/firebase.ts`: configuração original com fallback para renderizar instruções quando ambiente estiver ausente.
- `frontend/index.html`: idioma, título e metadados.
- `functions/src/index.ts`: votação, agregação, reconciliação e operações administrativas auditadas.
- `database.rules.json`, `storage.rules`, `firebase.json`: controle de acesso e preparação de deploy/emuladores.
- `testes/votacao.test.mjs`: testes das funções compiladas com implementação de banco simulada.
- `.gitignore`, `.env.example`, manifests/lock do backend e esta documentação.

## Banco e segurança

Registros existentes não foram alterados. Novos caminhos: `eventos/{id}`, `categorias/{id}`, `equipes/{id}`, `configuracoes/{eventoId}/associacoes/{predioId}/{categoriaId}`, `votos/{eventoId}/{uid}/{categoriaId}` e `rankings/{eventoId}/{categoriaId}/{uid}`.

Categorias identificam evento/curso/turno; prédio não divide ranking. O voto é criado por transação por usuário/categoria; repetição para mesma equipe retorna confirmação, outra equipe é rejeitada. Horário, perfil, atividade, evento, associação e regras confirmadas são verificados no servidor. Transação de voto não abrange mudanças simultâneas na configuração do evento/equipe; congelar organização durante votação e homologar essa condição antes de produção.

Agregação com retry mantém uma entrada por UID/categoria, sem incrementos duplicáveis. Ranking pode ficar temporariamente atrasado até a execução do trigger. Reconciliação administrativa repõe entradas a partir dos votos imutáveis. Pessoas são UIDs distintos, não soma dos votos. Ranking interno contém UIDs, acessíveis somente a administradores; não é um agregado público. Para grandes eventos, avaliar agregados compactos sem listeners de todas essas entradas.

Clientes não escrevem diretamente em votos, rankings, usuários ou organização. Funções administrativas exigem perfil ativo e geram auditoria. Regras negam acesso por padrão, protegem dados pessoais e restringem leitura de voto ao dono/admin. Storage exige claims administrativas e valida MIME/tamanho, mas MIME não comprova conteúdo binário. Validação de conteúdo/compressão no servidor é evolução pendente.

Remoção é arquivamento em todos os casos; votos e histórico permanecem. Não há exclusão física de equipe na interface.

## Testes realizados

- Frontend: TypeScript e build de produção aprovados; aviso de bundle maior que 500 kB permanece.
- Functions: TypeScript/build aprovados.
- Nove testes aprovados: imutabilidade/idempotência; concorrência simulada 100, 500 e 1.000 chamadas da mesma conta; falta de autenticação, inatividade e administrador; evento fechado/regras pendentes/equipe incompatível; professor autorizado; reexecução do agregador; identificador inválido.
- Simulações usam banco em memória, não comprovam comportamento do Emulator Suite, transações reais nem capacidade para 100/500/1.000 visitantes distintos.
- Auditoria npm: zero vulnerabilidades no frontend e no backend após atualização das novas dependências Admin/Functions. Não foi usado audit fix --force.
- Servidor local responde HTTP 200.
- Linter tentou executar, mas Windows Application Control bloqueou o binding nativo. Tentativa do binding WebAssembly falhou por pacote indisponível (404). Nenhuma política de segurança foi alterada.
- Emuladores não executados: Java ausente. Testes de regras, permissões Firebase, concorrência real e falhas de rede devem ser executados em ambiente habilitado.
- Inspeção visual via browser não executada: nenhum navegador disponível no conector. Responsividade de 320px foi preparada em CSS, não homologada visualmente.
- Login válido/inválido, recuperação real, Storage e funções implantadas não testados contra Firebase: não há `.env.local`, credenciais nem projeto selecionado neste checkout.

## Limitações e decisões pendentes

Não foi implantado em produção. Logo oficial ausente. Identificação pública definitiva, pesos de professores, regras de obrigatoriedade, visita aos dois prédios, alunos votantes, visibilidade pública, desempate, data, infraestrutura, plano e público estimado precisam de confirmação. A configuração de obrigatoriedade registra o escopo, mas não impõe conclusão nem calcula categorias personalizadas por visitante. Administrador não vota nesta versão.

Interface de organização reutiliza prédios/cursos/turnos existentes e permite categorias/associações. Cadastro e edição completos dos registros de prédio/curso/turno, filtros administrativos por todos os eixos, otimização de imagens, foco preso/restaurado nos modais, divisão do painel em módulo lazy e consolidação oficial dos vencedores ainda precisam de evolução. Categorias duplicadas são verificadas antes da gravação, mas criações administrativas simultâneas exigem homologação adicional. Rankings exibem contagem simples por equipe com votos separados por perfil no CSV; não há regra de ponderação aprovada.

Um usuário com múltiplas contas pode votar múltiplas vezes. Identificação por conta não comprova pessoa única.

## Referências técnicas

- [Realtime Database — regras](https://firebase.google.com/docs/database/security)
- [Realtime Database — transações](https://firebase.google.com/docs/database/web/read-and-write#save_data_as_transactions)

## Versionamento

Base: `develop`, árvore inicial limpa, remote origin existente, fetch executado. Commits e push constam no histórico Git. Nenhum arquivo `.env.local`, conta de serviço ou chave privada deve ser versionado. O hash final é informado na entrega da conversa.
