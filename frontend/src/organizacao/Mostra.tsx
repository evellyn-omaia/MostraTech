import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { useSessao } from "../autenticacao/Sessao";
import { useRegistro, valores } from "../servicos/dados";
import type { Categoria, Curso, Equipe, Evento, Predio, Turno } from "../tipos";
import {
  configuracaoVotacao,
  CURSOS,
  PREDIOS,
  resolverEdicao,
  TURNOS,
} from "../contratos/mostra";
import type { ConfiguracaoMostra } from "../contratos/mostra";
type Mapa<T> = Record<string, T>;
function useDadosMostra() {
  const tempoReal = useSessao().usuario?.perfil === "administrador";
  const interna = useRegistro<{ edicaoId?: string }>(
    "configuracoes/mostra",
    tempoReal,
  );
  const legados = useRegistro<Mapa<Evento>>("eventos", tempoReal);
  let edicaoId = "amostratec";
  let erroEdicao = "";
  try {
    edicaoId = resolverEdicao(interna.dados, legados.dados);
  } catch (erro) {
    erroEdicao = (erro as Error).message;
  }
  const predios = useRegistro<Mapa<Predio>>("predios", tempoReal);
  const cursos = useRegistro<Mapa<Curso>>("cursos", tempoReal);
  const turnos = useRegistro<Mapa<Turno>>("turnos", tempoReal);
  const categorias = useRegistro<Mapa<Categoria>>("categorias", tempoReal);
  const equipes = useRegistro<Mapa<Equipe>>("equipes", tempoReal);
  const configuracao = useRegistro<ConfiguracaoMostra>(
    `configuracoes/${edicaoId}`,
    tempoReal,
  );
  return {
    edicaoId,
    predios: valores(predios.dados).filter(
      (p) => PREDIOS.includes(p.id as (typeof PREDIOS)[number]) && p.ativo,
    ),
    cursos: valores(cursos.dados).filter(
      (c) => CURSOS.includes(c.id as (typeof CURSOS)[number]) && c.ativo,
    ),
    turnos: valores(turnos.dados).filter(
      (t) => TURNOS.includes(t.id as (typeof TURNOS)[number]) && t.ativo,
    ),
    categorias: valores(categorias.dados).filter(
      (c) => c.eventoId === edicaoId && c.ativa,
    ),
    equipes: valores(equipes.dados).filter((e) => e.eventoId === edicaoId),
    configuracao: configuracao.dados || {},
    votacao: configuracaoVotacao(configuracao.dados, legados.dados?.[edicaoId]),
    carregando: [
      interna,
      legados,
      predios,
      cursos,
      turnos,
      categorias,
      equipes,
      configuracao,
    ].some((r) => r.carregando),
    erro:
      erroEdicao ||
      [
        interna,
        legados,
        predios,
        cursos,
        turnos,
        categorias,
        equipes,
        configuracao,
      ].find((r) => r.erro)?.erro ||
      "",
  };
}
const ContextoMostra = createContext<ReturnType<typeof useDadosMostra> | null>(
  null,
);
export function ProvedorMostra({ children }: { children: ReactNode }) {
  const mostra = useDadosMostra();
  return (
    <ContextoMostra.Provider value={mostra}>{children}</ContextoMostra.Provider>
  );
}
export function useMostra() {
  const mostra = useContext(ContextoMostra);
  if (!mostra) throw Error("Provedor da mostra indisponível.");
  return mostra;
}
