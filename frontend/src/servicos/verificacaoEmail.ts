// Controle de reenvio do e-mail de confirmação (somente Firebase Authentication, sem serviços extras).
export const INTERVALO_REENVIO = 60_000;
const chave = (uid: string) => `verificacao-email:${uid}`;
export function registrarEnvio(uid: string, agora = Date.now()) {
  try { localStorage.setItem(chave(uid), String(agora)); } catch { /* armazenamento indisponível: só o limite do Firebase vale */ }
}
export function esperaReenvio(uid: string, agora = Date.now()) {
  let ultimo = 0;
  try { ultimo = Number(localStorage.getItem(chave(uid))) || 0; } catch { /* sem armazenamento */ }
  return Math.max(0, ultimo + INTERVALO_REENVIO - agora);
}
export function mensagemEnvio(erro: unknown) {
  const codigo = (erro as { code?: string })?.code || "";
  if (codigo === "auth/too-many-requests")
    return "O Firebase limitou temporariamente os envios para esta conta. Aguarde alguns minutos e tente novamente.";
  if (codigo === "auth/network-request-failed")
    return "Sem conexão com a internet. Verifique a rede e tente novamente.";
  if (codigo === "auth/user-token-expired" || codigo === "auth/requires-recent-login" || codigo === "auth/user-disabled")
    return "Sua sessão expirou. Volte ao login e entre novamente.";
  return "Não foi possível enviar o e-mail agora. Tente novamente em instantes.";
}
