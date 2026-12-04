# Frontend AmostraTec

React, TypeScript e Vite. Configuração, variáveis, testes e publicação estão no [README principal](../README.md).

No Vercel, use esta pasta como Root Directory, `npm ci`, `npm run build` e saída `dist`, com Node.js 24.x (a partir de 24.15). O arquivo `vercel.json` contém somente o fallback SPA. O Firebase continua responsável por autenticação, banco e regras de segurança.

Preserve `.env.local`. Nenhuma chave privada pode ser colocada em variáveis `VITE_`. Não use emuladores em builds publicados.
