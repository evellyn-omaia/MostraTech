// Contratos usados pelo navegador e pelo servidor. Nenhum dado de produção é criado aqui.
export const EDICAO_PADRAO = "amostratec";
export const PREDIOS = ["mecatronica", "automotiva"] as const;
export const CURSOS = ["automotiva", "mecanica", "mecatronica"] as const;
export const TURNOS = ["tarde", "noite"] as const;
export type SituacaoVotacao =
  "planejamento" | "aberto" | "pausado" | "encerrado";
export interface ConfiguracaoVotacao {
  situacao: SituacaoVotacao;
  inicioVotacao: number;
  fimVotacao: number;
  regrasConfirmadas: boolean;
}
export interface ConfiguracaoMostra {
  associacoes?: Record<string, Record<string, boolean>>;
  categoriasPorCursoTurno?: Record<string, string>;
  votacao?: ConfiguracaoVotacao;
  regrasConfirmadas?: boolean;
}
export interface ContagemEquipe {
  publico: number;
  professor: number;
  categoriaId: string;
  predioId: string;
}
export interface ResumoRanking {
  revisao: number;
  pessoas: number;
  votos: number;
  pessoasPorPredio: Record<string, number>;
  equipes: Record<string, ContagemEquipe>;
}
export function resolverEdicao(
  interna: { edicaoId?: string } | null,
  legados: Record<string, unknown> | null,
): string {
  if (interna?.edicaoId) return interna.edicaoId;
  const ids = Object.keys(legados || {});
  // Uma única edição anterior é reaproveitada, sem mover nem apagar votos.
  if (ids.length === 1) return ids[0];
  if (ids.length > 1)
    throw new Error(
      "Mais de uma edição legada. Defina configuracoes/mostra/edicaoId para preservar o histórico correto.",
    );
  return EDICAO_PADRAO;
}
export function configuracaoVotacao(
  configuracao: ConfiguracaoMostra | null,
  legado?: Partial<ConfiguracaoVotacao> | null,
): ConfiguracaoVotacao {
  return (
    configuracao?.votacao || {
      situacao: legado?.situacao || "planejamento",
      inicioVotacao: legado?.inicioVotacao || 0,
      fimVotacao: legado?.fimVotacao || 0,
      regrasConfirmadas: configuracao?.regrasConfirmadas === true,
    }
  );
}
export function votacaoAberta(
  configuracao: ConfiguracaoVotacao,
  agora: number,
): boolean {
  return (
    configuracao.situacao === "aberto" &&
    configuracao.regrasConfirmadas &&
    configuracao.inicioVotacao > 0 &&
    configuracao.fimVotacao > configuracao.inicioVotacao &&
    agora >= configuracao.inicioVotacao &&
    agora <= configuracao.fimVotacao
  );
}
