import { useCallback, useSyncExternalStore } from "react";
import { autenticacao } from "../configuracoes/firebase";
import { assinarRegistro, obterRegistro } from "./registros";
export { tentarNovamente } from "./registros";
import type { EstadoRegistro } from "./registros";
export async function executar(...parametros: Parameters<typeof import("./operacoes").executar>) {
  return (await import("./operacoes")).executar(...parametros);
}
export function useRegistro<T>(caminho: string | null, tempoReal = false) {
  const uid = autenticacao.currentUser?.uid || "";
  // A tabela já conserva a identidade. Após limpar a sessão, obtenha o registro da nova época.
  const registro = obterRegistro(uid, caminho, tempoReal);
  const assinar = useCallback(
    (avisar: () => void) => assinarRegistro(registro, avisar),
    [registro],
  );
  const snapshot = useCallback(
    () => registro.estado as EstadoRegistro<T>,
    [registro],
  );
  return useSyncExternalStore(assinar, snapshot);
}
export const valores = <T>(registro: Record<string, T> | null): T[] =>
  Object.values(registro || {});
export function mensagem(erro: unknown) {
  const codigo = (erro as { code?: string })?.code;
  if (codigo && ["auth/user-token-expired", "auth/invalid-user-token", "auth/user-disabled"].includes(codigo))
    return "Sua sessão expirou ou foi desativada. Entre novamente.";
  if (codigo === "auth/network-request-failed")
    return "Não foi possível conectar. Confira sua conexão e tente novamente.";
  if (codigo?.includes("already-exists"))
    return "Esta operação já foi registrada.";
  if (codigo?.includes("invalid-credential"))
    return "E-mail ou senha incorretos.";
  if (codigo?.includes("too-many-requests"))
    return "Muitas tentativas. Aguarde um momento.";
  if (erro instanceof Error && !codigo?.startsWith("auth/"))
    return erro.message;
  return "Não foi possível concluir. Confira os dados, sua conexão e tente novamente.";
}
