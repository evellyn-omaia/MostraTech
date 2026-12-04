# Operação e manutenção do AmostraTec

## Dados e permissões

A edição ativa é resolvida em `configuracoes/mostra/edicaoId`. O suporte a registros legados foi preservado para evitar mudanças de IDs ou votos; não há interface de gerenciamento anual ou sessões de votação.

```text
usuarios/{uid}
predios/{id}, cursos/{id}, turnos/{id}
categorias/{categoriaId}
equipes/{equipeId}
imagens/{equipeId}/{conteudo,atualizadoEm}
votos/{edicao}/{uid}/{categoriaId}
configuracoes/{edicao}/votacao
configuracoes/{edicao}/associacoes/{predio}/{categoria}
configuracoes/{edicao}/categoriasPorCursoTurno/{curso}_{turno}
```

Categorias novas usam `{edicao}_{curso}_{turno}`; IDs legados são reutilizados. Um único índice canônico por curso/turno impede categorias duplicadas como oportunidades adicionais de voto. Prédio não integra essa chave.

`database.rules.json` nega acesso na raiz. O autocadastro cria somente o perfil público do próprio UID, com e-mail do token e timestamp do servidor. Perfis existentes não são editáveis pelo cliente; operadores do projeto autorizam docentes e administradores pelo Console.

Novos votos exigem usuário ativo, UID autenticado correspondente, perfil público com e-mail confirmado ou professor, categoria/equipe ativas e compatíveis, curso/turno/prédio ativos, associação e índice canônico corretos. O período é validado com `now` do Firebase. O timestamp deve ser resolvido por `{ ".sv": "timestamp" }`. Somente um registro inexistente pode ser criado: nenhum cliente, inclusive administrador, pode modificar, excluir ou substituir votos confirmados. Em resposta perdida/concorrência, o serviço confirma o registro oficial antes de declarar sucesso.

Administradores ativos criam novas equipes em categorias associadas mesmo com a votação aberta ou votos existentes. Essa permissão não altera a estrutura de equipes já cadastradas. Arquivamento e mudanças de categoria/prédio/participação seguem bloqueados após qualquer voto da edição, inclusive se a votação for pausada. Nome, descrição e fotografia podem ser editados. Categorias e associações são preparadas antes da votação.

Rankings persistidos, resumos e agregações legadas não são fontes atuais dos resultados nem aceitam escritas pelo cliente. Auditoria histórica permanece preservada e protegida; a arquitetura atual não gera uma trilha independente de auditoria por backend.

## Cache e carregamento inicial

`servicos/registros.ts` compartilha os registros por UID, caminho e modo de leitura. A leitura REST inicial começa junto ao listener; o primeiro snapshot invalida uma resposta REST anterior para impedir sobrescrita por dados atrasados. O estado distingue ausência real de dados, consulta pendente, erro e confirmação da conexão.

REST usa cache em memória de 60 segundos, deduplicação e timeout de 20 segundos. Uma escrita invalida os caminhos relacionados. Dados de outra época de sessão são descartados antes/depois da requisição. Logout encerra assinaturas, cache e registros anteriores; uma sessão nova nunca herda ranking privado da anterior.

Categorias, equipes e configuração usam assinaturas compartilhadas; cada votante acompanha apenas os próprios votos. O administrador acompanha os votos da edição. As assinaturas reutilizam uma conexão SDK; o último encerramento chama `goOffline`. Não há polling do banco nem listener por card. O debounce de 50 ms evita duplicação nas montagens do StrictMode.

Falhas transitórias têm no máximo três repetições em 1, 3 e 8 segundos; 401/403 não repetem automaticamente. Ausência do primeiro snapshot por 10 segundos gera diagnóstico sem atrasar a leitura REST. Offline conserva o último estado e marca desatualização; reconexão e **Tentar novamente** revalidam os dados sem F5.

## Fotografias, resultados e limites

O upload administrativo aceita JPG/PNG/WebP até 5 MB e 40 megapixels. Canvas redimensiona para até 1200 px no maior lado e comprime para WebP/JPEG, com limite de 273091 caracteres no banco (aproximadamente 200 KiB binários). Originais não são enviados. `fotoUrl` guarda referência `rtdb:{id}`; URLs HTTPS legadas continuam legíveis.

As fotos são consultadas separadamente quando se aproximam da viewport, com cache, lazy loading e fallback. Regras validam perfil, campos, prefixo e tamanho; não decodificam pixels nem fazem antivírus. Uma foto enviada antes de falha no cadastro pode ficar órfã: conferir referências antes de qualquer limpeza manual no Console.

O ranking é determinístico sobre votos oficiais, separa público/professores e conta pessoas por UID. Um UID não comprova uma pessoa física; contas múltiplas continuam sendo uma limitação. O filtro de prédio não muda a classificação da categoria. O CSV usa o mesmo resumo, neutraliza fórmulas e não exporta UIDs ou e-mails.

O plano Spark tem cotas de conexão, armazenamento, tráfego e autenticação; acompanhe Usage no Console e confira [limites RTDB](https://firebase.google.com/docs/database/usage/limits), [uso e faturamento](https://firebase.google.com/docs/database/usage/billing), [Authentication](https://firebase.google.com/docs/auth/limits) e condições do plano antes da mostra. Não vincule faturamento nem faça upgrade automático. Fotos em Base64 acrescentam cerca de 33% ao volume e compartilham as cotas do banco. Os testes locais não comprovam capacidade para centenas de visitantes simultâneos.

## Backup, compatibilidade e recuperação

Exporte a raiz pelo Realtime Database Console antes de qualquer manutenção. Guarde o JSON protegido, em `backups/` ou fora do repositório, com outra cópia segura. Essa pasta é ignorada pelo Git. Não sobrescreva backups anteriores.

O preparador abaixo só lê um backup local e escreve um patch aditivo; não acessa rede, SDK ou credenciais:

```powershell
node scripts/preparar-migracao.mjs backups/antes.json backups/patch.json
```

Ele acrescenta, se faltarem, `configuracoes/mostra/edicaoId`, o índice canônico por curso/turno e configuração legada pausada/não confirmada. Não altera IDs, usuários ou votos. Ambiguidade de edição, pares duplicados e histórico inconsistente interrompem o preparo. Inspecione o patch e teste numa cópia isolada antes de aplicar manualmente com autorização.

Para ensaiar, use um projeto `demo-` e emuladores Auth/RTDB. Os testes automáticos usam fixtures sintéticas e substituem o namespace demo; não reutilize neles cópias com dados pessoais. Nunca execute `database:set /` sobre a produção. Ao recuperar, compare o backup e restaure somente os caminhos afetados: não substitua a raiz sobre registros mais novos.

Os exemplos `dados-iniciais.json` e `administrador-inicial.json` são referências de estrutura, não importadores. O segundo contém UID/e-mail fictícios; substitua-os somente numa operação autorizada. Não importe o nó `usuarios` sobre cadastros existentes.

## Limpeza manual e publicação das regras

A aplicação não possui limpeza administrativa. Para remover votos pelo Firebase Console, o operador autorizado deve confirmar o projeto, pausar a votação, exportar backup, revisar o período/caminho exato e preservar usuários, equipes, categorias e configurações. Não há script de exclusão de produção neste repositório. Depois da remoção manual, reabrir a votação permitirá novos registros nos caminhos que ficaram vazios.

Publique as regras somente após revisão, ensaio e autorização operacional. O comando manual é `firebase deploy --only database --project SEU_PROJETO_FIREBASE`. O frontend Vercel não publica regras e não contém credenciais administrativas. Antes de abrir a votação, confirme a versão das regras instalada no Console e homologue uma conta de cada perfil no domínio definitivo.

## Marca e homologação externa

O componente existente usa o SVG institucional local quando disponível; caso contrário, mantém o tratamento visual atual. A inclusão de um SVG oficial depende de autorização e não faz parte da preparação técnica. Não obtenha logos de origem desconhecida.

A validação automatizada cobre autenticação e popup Google simulados no emulador. Login Google real, entrega de e-mails e câmera física de celular devem ser homologados no domínio definitivo após a publicação manual. Não use votos artificiais na produção para reproduzir testes sem autorização.
