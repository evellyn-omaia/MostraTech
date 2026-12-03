import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { onAuthStateChanged } from "firebase/auth";
import type { User } from "firebase/auth";
import { autenticacao } from "../configuracoes/firebase";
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
  return (
    <ContextoSessao.Provider
      value={{
        conta,
        usuario: perfil.dados,
        carregando: carregando || (!!conta && perfil.carregando),
        erro: perfil.erro,
      }}
    >
      {children}
    </ContextoSessao.Provider>
  );
}
export function useSessao() {
  return useContext(ContextoSessao);
}
