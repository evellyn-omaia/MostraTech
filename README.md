# AmostraTec — Firebase Spark

Sistema de votação da Mostra Técnica do SENAI. React/TypeScript/Vite, Firebase Authentication, Realtime Database e Firebase Hosting estático. Custo obrigatório: **R$ 0,00**, dentro das cotas Spark, sem cartão, faturamento, Functions, Storage ou Vercel.

Veja o [relatório da refatoração](documentacao/entrega.md) para arquitetura, segurança, limites, imagens, resultados dos testes e pendências de produção.

## Executar no Windows PowerShell

Execute na raiz deste repositório, na branch `develop`:

```powershell
git status
git branch --show-current
npm.cmd ci --prefix frontend
npm.cmd run dev --prefix frontend
```

Abra o endereço que o Vite informar. **Preserve `frontend/.env.local` existente.** Não copie `.env.example` sobre ele. O CLI já instalado não precisa ser reinstalado. Se `firebase.cmd` não estiver no PATH desta sessão:

```powershell
$env:Path = "$env:APPDATA\npm;$env:Path"
firebase.cmd --version
```

Configurações públicas utilizadas (exemplo em `frontend/.env.example`): `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_DATABASE_URL`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`. QR Codes usam `VITE_PUBLIC_APP_URL=https://mostratec-d6243.web.app`; logo oficial local em `frontend/public/marca/senai-oficial.svg` (arquivo autorizado ainda pendente). `VITE_USE_EMULATORS=false` para o ambiente existente. Variáveis antigas de Functions/Storage podem permanecer no `.env.local`, mas não são lidas. Não há segredo administrativo em variável `VITE_`.

## Configurar o Console sem contratar serviços

1. No projeto **mostratec-d6243**, confirme o plano **Spark**, sem vincular faturamento. Não crie outro projeto ou administrador.
2. Authentication → Sign-in method: mantenha e-mail/senha. Para o botão Google, habilite Google e escolha o e-mail de suporte institucional. Não habilite SMS. Em Settings → Authorized domains, confira `mostratec-d6243.web.app`, `mostratec-d6243.firebaseapp.com` e `localhost` para desenvolvimento.
3. Confirme o perfil administrativo **já existente** em `usuarios/{uid}`: `ativo: true`, `perfil: administrador`. Não substitua o nó `usuarios` nem importe o exemplo de administrador sobre ele. Professores são autorizados por operador no Console, nunca pelo autocadastro.
4. Faça backup e prepare a compatibilidade descrita abaixo antes de publicar as regras. Os nós existentes de usuários, prédios, cursos, turnos, categorias, equipes, votos e configurações são preservados.
5. Hosting: use o Hosting tradicional de arquivos estáticos. Não use App Hosting. O `firebase.json` já aponta para `frontend/dist` e possui fallback SPA.

## Backup e compatibilidade com registros legados

Nenhuma migração ou publicação de produção é executada pelos scripts. O preparador **somente lê um backup local e escreve um patch aditivo**, sem SDK, rede ou credencial. Duplicidade de curso/turno, múltiplas edições ambíguas, índice conflitante ou histórico inconsistente interrompem o preparo.

```powershell
New-Item -ItemType Directory -Force backups
firebase.cmd database:get / --project mostratec-d6243 --output backups/antes-spark.json
node scripts/preparar-migracao.mjs backups/antes-spark.json backups/patch-spark.json
Get-Content backups/patch-spark.json
```

`backups/` é ignorado pelo Git. Guarde outra cópia protegida. O patch acrescenta somente `configuracoes/mostra/edicaoId`, índices faltantes em `configuracoes/{edicao}/categoriasPorCursoTurno/{curso}_{turno}` e, se necessário, uma configuração de votação legada **pausada**, sem confirmar regras. Não muda IDs e não toca votos ou usuários. Um índice por curso/turno impede abrir categorias duplicadas como oportunidades extras de voto.

Antes da aplicação em produção, teste sobre uma cópia no emulador e revise os resultados. Para testar uma cópia de dados reais, siga as políticas institucionais de proteção desses dados; os testes automáticos usam somente dados sintéticos. Em um terminal separado, inicie os emuladores com JDK 21 disponível nesta sessão:

```powershell
firebase.cmd emulators:start --only auth,database --project demo-amostratec-test
```

Em outro terminal, com os emuladores já ativos:

```powershell
$env:FIREBASE_DATABASE_EMULATOR_HOST = '127.0.0.1:9000'
firebase.cmd database:set / backups/antes-spark.json --project demo-amostratec-test
firebase.cmd database:update / backups/patch-spark.json --project demo-amostratec-test
firebase.cmd database:get /configuracoes --project demo-amostratec-test
Remove-Item Env:FIREBASE_DATABASE_EMULATOR_HOST
```

Não reutilize essa base com dados reais nos testes automáticos, que substituem apenas o namespace demo por fixtures sintéticas. **A aplicação do patch em produção é uma etapa separada, após revisão e autorização operacional**, com a votação pausada e backup disponível:

```powershell
# Somente quando a migração revisada estiver autorizada:
firebase.cmd database:update / backups/patch-spark.json --project mostratec-d6243
```

Não use `database:set /` em produção. Para desfazer somente os acréscimos da migração, compare o backup com o patch e remova apenas caminhos que não existiam; restaure os valores anteriores apenas nos caminhos realmente alterados. Não restaure a raiz sobre votos novos. Em caso de inconsistência legada, mantenha a votação pausada e faça revisão humana; o script não escolhe quais votos excluir ou mover.

## Testar em ambiente isolado

Pré-requisito adicional dos emuladores: JDK 21. A execução desta refatoração utilizou o ZIP oficial do Microsoft OpenJDK extraído temporariamente, sem alterar a instalação de Java do Windows. Configure `$env:JAVA_HOME` e anteponha `"$env:JAVA_HOME\bin;"` ao PATH da sessão, se necessário.

```powershell
npm.cmd test --prefix frontend
node --test testes/migracao.test.mjs
firebase.cmd emulators:exec --only auth,database --project demo-amostratec-test 'node --test testes/emuladores.test.mjs'
firebase.cmd emulators:exec --only auth,database --project demo-amostratec-test 'node testes/navegador.mjs'
npm.cmd run build --prefix frontend
npm.cmd run lint --prefix frontend
npm.cmd audit --prefix frontend
```

O teste de navegador usa Microsoft Edge instalado, inicia Vite isolado na porta 5179 e injeta configurações **demo** no processo. Não altera `.env.local` nem encerra o servidor de desenvolvimento do usuário. Evidências locais ficam em `test-results/`, ignorado no Git. A suíte de regras exige emuladores para executar; um resultado SKIP fora deles não é homologação.

## Publicar gratuitamente — etapa futura autorizada

Após backup, compatibilidade e homologação, mantenha `VITE_USE_EMULATORS=false`. Ajuste **somente se necessário** `VITE_PUBLIC_APP_URL` no arquivo de ambiente existente, sem substituir as outras configurações. A aplicação possui fallback para o domínio acima.

```powershell
npm.cmd run build --prefix frontend
firebase.cmd deploy --only database,hosting --project mostratec-d6243
```

Esse comando publica `database.rules.json` e `frontend/dist`. Não publica Functions nem Storage. Não foi executado nesta refatoração. Confirme a URL mostrada pelo CLI antes de distribuir QR Codes: o domínio esperado é `https://mostratec-d6243.web.app`, ainda dependente dessa publicação. Se a compatibilidade do banco não estiver pronta, não abra a votação.

## Conferir as funcionalidades

1. Entre com a conta administrativa existente. Dashboard deve abrir com zero equipes/votos, sem cadastro de evento.
2. Organização → associe curso/turno ao prédio antes do primeiro voto. Os dois prédios do arquivo inicial são `mecatronica` e `automotiva`; confira os IDs no banco real antes de imprimir os códigos.
3. Equipes → Adicionar equipe: nome, descrição, prédio, curso, turno e fotografia JPG/PNG/WebP de até 5 MB. A imagem é redimensionada proporcionalmente a até 1200 px no maior lado, comprimida para até 200 KiB binários e armazenada separadamente. Formulário preserva pré-visualização e foto grande nos cards.
4. Edite nome, descrição e foto. Arquivamento é permitido antes do primeiro voto, com votação fechada. Depois do primeiro voto, o banco bloqueia alterações estruturais e arquivamento em toda a edição, mesmo após pausar. Nunca há exclusão definitiva pela aplicação.
5. Dashboard → Controle da votação: configure início/fim, confirme as regras organizacionais e abra a votação. Não trate a contagem simples como ponderação definitiva de professores.
6. Use outra conta pública com e-mail confirmado ou professor autorizado. Acesse `/?predio=mecatronica`; leia as instruções, escolha turno/curso, abra os detalhes e confirme o voto. O progresso vem do banco e atualiza sem F5, inclusive após disponibilizar novas categorias com equipes elegíveis. Nova tentativa na mesma categoria não pode substituir o voto. Categorias, equipes, configuração e votos individuais compartilham a conexão em tempo real existente; as assinaturas são reutilizadas entre as etapas e encerradas ao sair.
7. Dashboard: confira pessoas distintas, votos, perfis separados, categoria, empate e percentuais; o filtro de prédio não altera a classificação oficial. Exportar resultados usa os mesmos votos do painel, sem UIDs ou e-mails.
8. Organização → dois QR Codes gerados localmente pela biblioteca `qrcode`, com download PNG. Confirme seus destinos após o deploy: `https://mostratec-d6243.web.app/?predio=mecatronica` e `https://mostratec-d6243.web.app/?predio=automotiva`. O contexto sobrevive ao login.
9. Todas as etapas públicas têm **Voltar** antes do conteúdo. O retorno entre etapas preserva sessão e votos; somente voltar das instruções ao login encerra a sessão.
10. Dashboard → Votação → **Apagar votações e resultados**: exige votação pausada ou encerrada, revisão do escopo (edição atual ou todas), ciência dos efeitos e uma segunda verificação digitando `APAGAR VOTACOES`. A limpeza atômica remove votos e resultados, preserva usuários, projetos, equipes e auditoria, e mantém a votação fechada. É permanente; após reabrir a votação os usuários poderão votar novamente. Depende das novas regras publicadas no Firebase. Nenhum deploy é feito automaticamente.

Validação de proporções, navegação e limpeza: [relatório](documentacao/proporcoes-e-limpeza.txt) e [capturas desktop/mobile](documentacao/capturas-proporcoes/).

## Operação com orçamento zero

Não vincule Cloud Billing. Ao atingir cotas, aguarde o restabelecimento ou reduza o consumo; não faça upgrade automático. REST reduz conexões persistentes, mas não remove cotas, tráfego, limites de requisições ou risco de indisponibilidade. Monitore Usage no Console durante ensaio e mostra. Não existe comprovação de capacidade para centenas de visitantes simultâneos. Consulte as estimativas e restrições do relatório antes de divulgar o sistema.
