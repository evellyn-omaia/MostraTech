import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { useMostra } from "../organizacao/Mostra";
import { useRegistro } from "../servicos/dados";
import type { Voto } from "../tipos";
const Contexto = createContext<ReturnType<
  typeof useRegistro<Record<string, Record<string, Voto>>>
> | null>(null);
export function ProvedorResultados({ children }: { children: ReactNode }) {
  const mostra = useMostra();
  const ranking = useRegistro<Record<string, Record<string, Voto>>>(
    mostra.organizacaoCarregando ? null : `votos/${mostra.edicaoId}`,
    true,
  );
  return <Contexto.Provider value={ranking}>{children}</Contexto.Provider>;
}
export function useResultados() {
  const compartilhado = useContext(Contexto);
  const mostra = useMostra();
  const direto = useRegistro<Record<string, Record<string, Voto>>>(
    compartilhado ? null : `votos/${mostra.edicaoId}`,
    true,
  );
  return compartilhado || direto;
}
