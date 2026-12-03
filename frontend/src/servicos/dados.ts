import { useEffect, useState } from "react";
import { onValue, ref } from "firebase/database";
import { httpsCallable } from "firebase/functions";
import { bancoDados, funcoes } from "../configuracoes/firebase";
export function useRegistro<T>(caminho: string | null) {
  const [dados, definirDados] = useState<T | null>(null);
  const [erro, definirErro] = useState("");
  const [carregando, definirCarregando] = useState(true);
  useEffect(() => {
    definirDados(null);
    definirErro("");
    definirCarregando(true);
    if (!caminho) {
      definirCarregando(false);
      return;
    }
    return onValue(
      ref(bancoDados, caminho),
      (s) => {
        definirDados(s.val());
        definirCarregando(false);
      },
      () => {
        definirDados(null);
        definirErro(
          "Não foi possível carregar os dados. Verifique sua conexão e permissão.",
        );
        definirCarregando(false);
      },
    );
  }, [caminho]);
  return { dados, erro, carregando };
}
export async function executar(nome: string, dados: unknown) {
  return httpsCallable(funcoes, nome)(dados);
}
export const valores = <T>(registro: Record<string, T> | null): T[] =>
  Object.values(registro || {});
export function mensagem(erro: unknown) {
  const codigo = (erro as { code?: string })?.code;
  return codigo?.includes("already-exists")
    ? "Esta operação já foi registrada."
    : codigo?.includes("failed-precondition")
      ? "Operação indisponível. Confira as associações e pause a votação antes de alterar equipes. Equipes com votos não podem mudar de categoria."
      : codigo?.includes("invalid-credential")
        ? "E-mail ou senha incorretos."
        : codigo?.includes("too-many-requests")
          ? "Muitas tentativas. Aguarde um momento."
          : "Não foi possível concluir. Confira os dados, sua conexão e tente novamente.";
}
