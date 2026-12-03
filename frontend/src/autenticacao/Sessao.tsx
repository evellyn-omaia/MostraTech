import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { onAuthStateChanged } from "firebase/auth";
import type { User } from "firebase/auth";
import { autenticacao } from "../configuracoes/firebase";
import { horarioServidor, requisitar } from "../servicos/rest";
import { useRegistro } from "../servicos/dados";
import type { Usuario } from "../tipos";
const ContextoSessao = createContext<{
  conta: User | null;
  usuario: Usuario | null;
  carregando: boolean;
  erro: string;
}>({ conta: null, usuario: null, carregando: true, erro: "" });
export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [conta, definirConta] = useState<User | null>(null);
  const [carregando, definirCarregando] = useState(true);
  useEffect(
    () =>
      onAuthStateChanged(autenticacao, (conta) => {
        definirConta(conta);
        definirCarregando(false);
      }),
    [],
  );
  const perfil = useRegistro<Usuario>(conta ? `usuarios/${conta.uid}` : null);
  const [erroCadastro, definirErroCadastro] = useState("");
  useEffect(() => {
    if (!conta || perfil.carregando || perfil.erro || perfil.dados) return;
    let vigente = true;
    requisitar(`usuarios/${conta.uid}`, "PUT", {
      id: conta.uid,
      nome: conta.displayName || "Visitante",
      email: conta.email,
      perfil: "publico",
      ativo: true,
      criadoEm: horarioServidor,
    }).catch(() => {
      if (vigente)
        definirErroCadastro(
          "Não foi possível criar o perfil público. Recarregue para tentar novamente.",
        );
    });
    return () => {
      vigente = false;
    };
  }, [conta, perfil.carregando, perfil.erro, perfil.dados]);
  return (
    <ContextoSessao.Provider
      value={{
        conta,
        usuario: perfil.dados,
        carregando:
          carregando ||
          (!!conta &&
            (perfil.carregando ||
              (!perfil.dados && !perfil.erro && !erroCadastro))),
        erro: perfil.erro || erroCadastro,
      }}
    >
      {children}
    </ContextoSessao.Provider>
  );
}
export function useSessao() {
  return useContext(ContextoSessao);
}
