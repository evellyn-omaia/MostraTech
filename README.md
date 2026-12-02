# AmostraTec — votação SENAI

Implementação sobre a base React + TypeScript + Vite existente. Banco exclusivo: Firebase Realtime Database. Não houve alteração de banco remoto, contratação, migração automática ou deploy Firebase.

## Executar

```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local
# Preencha .env.local com a configuração do seu projeto Firebase.
npm run dev
```

Sem ambiente configurado, a tela de login apresenta um aviso e não assina listeners do banco. `npm run build` verifica TypeScript e gera o frontend. Para o servidor: `cd functions`, `npm ci`, `npm run build`, `npm test`.

## Preparação externa necessária

1. Configurar o projeto Firebase existente e habilitar Authentication por e-mail/senha, Realtime Database e Storage. Configuração original preservada; nenhuma credencial foi localizada neste checkout.
2. Provisionar contas pelo operador em Authentication e `usuarios/{uid}`, com perfil e ativo definidos por operador confiável. Não há autocadastro de privilégios. O acesso público inicial também exige conta provisionada; validação pública de e-mail segue pendente.
3. Administrador que envia fotografias precisa das custom claims `administrador: true` e `ativo: true`, além do registro ativo administrativo no banco. Ao desativar administrador, revogar claims/tokens também. Storage não consulta o Realtime Database: revogação não é imediata enquanto o token antigo for válido.
4. Criar um evento em planejamento pelo painel. Reutilizar `documentacao/dados-iniciais.json` apenas se os registros ainda não existirem; nunca importar sobre a raiz de produção.
5. Cadastrar categorias e associações prédio/categoria. Cadastrar equipes e imagens. Definir data e horários reais (São Paulo), confirmar regras com a organização e abrir a votação. O servidor exige estado aberto e janela válida; não há scheduler que altere o estado automaticamente.
6. Instalar Firebase CLI e Java compatível com Emulator Suite. Executar testes integrados antes de produção. Selecionar explicitamente o projeto e então publicar rules/functions/hosting com Firebase CLI. Cloud Functions/Storage podem exigir faturamento: não foi ativado nem autorizado nesta execução.
7. Fornecer a logo oficial SENAI em `frontend/public/marca/` e integrá-la antes da entrega institucional. Nenhuma logo foi inventada; a interface usa somente o nome AmostraTec e referência textual ao SENAI.

## Entrega e verificação

Consulte [relatório técnico](documentacao/entrega.md), incluindo limitações e testes ainda necessários. Não considerar esta versão homologada para produção antes dessa validação.
