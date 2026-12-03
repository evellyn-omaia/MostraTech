import { useEffect, useState } from "react";
import { goOffline, goOnline, onValue, ref } from "firebase/database";
import { bancoDados } from "../configuracoes/firebase";
import { consultar, eventoDados } from "./rest";
export { executar } from "./operacoes";
let ouvintes = 0;
export function useRegistro<T>(caminho: string | null, tempoReal = false) {
  const [dados, definirDados] = useState<T | null>(null);
  const [erro, definirErro] = useState("");
  const [carregando, definirCarregando] = useState(true);
  const [caminhoCarregado, definirCaminhoCarregado] = useState<string | null>(
    null,
  );
  useEffect(() => {
    let vigente = true;
    definirDados(null);
    definirErro("");
    definirCarregando(!!caminho);
    if (!caminho) return;
    const sucesso = (valor: T | null) => {
      if (vigente) {
        definirCaminhoCarregado(caminho);
        definirDados(valor);
        definirErro("");
        definirCarregando(false);
      }
    };
    const falha = () => {
      if (vigente) {
        definirCaminhoCarregado(caminho);
        definirErro(
          "Não foi possível carregar os dados. Verifique sua conexão e permissão.",
        );
        definirCarregando(false);
      }
    };
    if (tempoReal) {
      if (ouvintes++ === 0) goOnline(bancoDados);
      const encerrar = onValue(
        ref(bancoDados, caminho),
        (s) => sucesso(s.val()),
        falha,
      );
      return () => {
        vigente = false;
        encerrar();
        if (--ouvintes === 0) goOffline(bancoDados);
      };
    }
    const carregar = () => {
      consultar<T | null>(caminho).then(sucesso, falha);
    };
    const atualizar = (evento: Event) => {
      const alvo = (evento as CustomEvent<string>).detail;
      if (
        alvo === caminho ||
        alvo.startsWith(caminho + "/") ||
        caminho.startsWith(alvo + "/")
      )
        carregar();
    };
    carregar();
    window.addEventListener(eventoDados, atualizar);
    return () => {
      vigente = false;
      window.removeEventListener(eventoDados, atualizar);
    };
  }, [caminho, tempoReal]);
  return {
    dados: caminhoCarregado === caminho ? dados : null,
    erro,
    carregando: !!caminho && (carregando || caminhoCarregado !== caminho),
  };
}
export const valores = <T>(registro: Record<string, T> | null): T[] =>
  Object.values(registro || {});
export function mensagem(erro: unknown) {
  const codigo = (erro as { code?: string })?.code;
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
