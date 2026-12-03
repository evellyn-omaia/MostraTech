# AmostraTec — votação SENAI

Aplicação da Mostra Técnica: **Login → Prédio → Turno e curso → Equipes**. Administração: **Dashboard → Equipes → Cursos**. Interface compacta azul e branca baseada no modelo fornecido, com cabeçalhos curtos, accordion vertical e fotografias grandes.

Não existe cadastro, seleção ou gerenciamento de eventos na interface. O dashboard abre com zero equipes e zero votos. A identidade interna dos votos é resolvida automaticamente e preserva uma edição legada existente.

## Executar localmente

Na raiz do repositório:

```powershell
npm ci --prefix frontend
npm ci --prefix functions
npm run dev --prefix frontend
```

O `.env.local` existente foi preservado. Para outra máquina, copie `frontend/.env.example` para `frontend/.env.local` e preencha as variáveis. Nunca envie esse arquivo ao GitHub.

Use a conta administrativa já existente. Não é necessário criar outro administrador nem outro projeto Firebase. O registro autorizado em `usuarios/{uid}` continua sendo a fonte do perfil. Público e professores usam a mesma interface de votação.

Na seção **Cursos**, associe os cursos e turnos aos prédios. A categoria é resolvida automaticamente, reaproveitando os registros anteriores. Na seção **Equipes**, cadastre os projetos. O controle de abertura fica recolhido dentro de Cursos e não bloqueia o dashboard nem os cadastros.

## Verificações

```powershell
npm test --prefix frontend
npm run build --prefix frontend
npm run build --prefix functions
npm test --prefix functions
npm run lint --prefix frontend
npm audit --prefix frontend
npm audit --prefix functions
```

Testes de interface usam JSDOM: não substituem inspeção visual e medições de layout em navegador. Testes unitários de servidor usam banco simulado: não representam carga real do Firebase.

## Vercel

Importe este repositório e mantenha **Root Directory na raiz do repositório**. O `vercel.json` define instalação, build, saída `frontend/dist` e fallback SPA. A raiz precisa incluir também `functions/src/contratos/mostra.ts`, contrato compartilhado sem dependências de servidor.

Configure na Vercel as variáveis de `frontend/.env.example`, inclusive:

- `VITE_PUBLIC_APP_URL`: endereço HTTPS público da aplicação, usado nos dois QR Codes. URLs localhost não são aceitas.
- `VITE_FIREBASE_FUNCTIONS_REGION`: região das funções existentes; padrão `us-central1`.
- `VITE_SENAI_LOGO_URL`: arquivo oficial autorizado, opcional. Alternativamente disponibilize `frontend/public/marca/senai-oficial.svg`. Enquanto ausente, aparece apenas a referência textual SENAI; não foi criada uma logo substituta.
- `VITE_USE_EMULATORS=false` em publicação. A conexão com emuladores só é habilitada em desenvolvimento.

Autorize o domínio da Vercel no Firebase Authentication. A Vercel publica somente o frontend; funções e regras são publicadas separadamente.

## Backend Firebase existente

Após testes e seleção explícita do projeto existente:

```powershell
firebase deploy --only database,storage,functions --project SEU_PROJETO_EXISTENTE
```

Nenhum deploy Firebase, importação de dados de produção, alteração de plano ou contratação foi realizado nesta revisão. Functions/Storage dependem da disponibilidade desses serviços no projeto. A função `autorizarUpload` verifica o administrador existente no Realtime Database e sincroniza suas claims para o envio de imagens; não cria uma nova conta.

Se já houver votos anteriores à revisão, use **Dashboard → Conferir resultados → Conferir votos registrados** uma vez para preencher os resumos novos. Os votos originais e os rankings anteriores permanecem intactos.

## Emuladores e carga

Requer Java compatível e Firebase CLI. Use exclusivamente o projeto demonstrativo abaixo, separado de produção:

```powershell
firebase emulators:exec --project demo-amostratec-test --only auth,database,functions,storage "npm test --prefix functions"
firebase emulators:exec --project demo-amostratec-test --only auth,database,functions "node testes/carga.mjs 100"
```

O script aceita `100`, `500` ou `1000` contas distintas e registra sucesso, votos persistidos e latência. Ele redefine somente o namespace dedicado dos emuladores. Nunca use esses dados sobre produção. A suíte integrada é explicitamente ignorada quando o Emulator Suite não está ativo.

[Relatório completo da revisão, arquivos e limitações](documentacao/entrega.md).
