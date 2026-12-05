// Contratos do domínio usados pelo frontend. Nenhum dado de produção é criado aqui.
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
  // Índice de equipes ativas por categoria e prédio, mantido junto das equipes e verificado pelas regras.
  projetosAtivos?: Record<string, Record<string, Record<string, true>>>;
}
export interface ContagemEquipe {
  semPerfil?: number;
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
  pessoasPublico: number;
  pessoasProfessor: number;
  votosPublico: number;
  votosProfessor: number;
  votosSemPerfil: number;
  votosSemEquipe: number;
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
// Mesmo critério das Security Rules: domínio institucional exato e e-mail verificado.
export const DOMINIO_DOCENTE = /^[^@]+@docente[.]senai[.]br$/;
export function perfilPorConta(conta: { email?: string | null; emailVerified: boolean }): "professor" | "publico" {
  return conta.emailVerified && !!conta.email && DOMINIO_DOCENTE.test(conta.email) ? "professor" : "publico";
}
export type EstadoVotacao = "planejamento" | "agendada" | "aberta" | "pausada" | "encerrada";
// Situação efetiva: o horário final prevalece sobre qualquer situação gravada.
export function estadoVotacao(configuracao: ConfiguracaoVotacao, agora: number): EstadoVotacao {
  const { situacao, inicioVotacao, fimVotacao } = configuracao;
  if (situacao === "encerrado") return "encerrada";
  if ((situacao === "aberto" || situacao === "pausado") && fimVotacao > 0 && agora > fimVotacao) return "encerrada";
  if (situacao === "pausado") return "pausada";
  if (situacao === "aberto" && inicioVotacao > 0 && fimVotacao > inicioVotacao)
    return agora < inicioVotacao ? "agendada" : "aberta";
  return "planejamento";
}
