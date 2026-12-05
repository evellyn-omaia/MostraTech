import type { ConfiguracaoMostra, ConfiguracaoVotacao } from "../contratos/mostra";
import type { Categoria, Curso, Equipe, Predio, Turno } from "../tipos";
export interface ItemVerificacao { id: string; titulo: string; aprovado: boolean; detalhe: string }
export interface DadosVerificacao {
  edicaoId: string;
  categorias: Categoria[];
  equipes: Equipe[];
  cursos: Curso[];
  turnos: Turno[];
  predios: Predio[];
  configuracao: ConfiguracaoMostra;
}
export const caminhoIndice = (edicao: string, categoria: string, predio: string, equipe: string) =>
  `configuracoes/${edicao}/projetosAtivos/${categoria}/${predio}/${equipe}`;
// Equipe apta a receber votos: ativa, na edição, com prédio ativo, associação e categoria mapeada.
export function equipeElegivel(e: Equipe, d: DadosVerificacao) {
  const categoria = d.categorias.find((c) => c.id === e.categoriaId);
  return !!categoria && e.ativa && e.eventoId === d.edicaoId && categoria.ativa &&
    d.predios.some((p) => p.id === e.predioId && p.ativo) &&
    d.configuracao.associacoes?.[e.predioId]?.[e.categoriaId] === true &&
    d.configuracao.categoriasPorCursoTurno?.[`${categoria.cursoId}_${categoria.turnoId}`] === categoria.id;
}
// Espelha as verificações das Security Rules com mensagens compreensíveis; não substitui as regras.
export function verificarAgendamento(
  d: DadosVerificacao,
  horarios: Pick<ConfiguracaoVotacao, "inicioVotacao" | "fimVotacao">,
  atual: ConfiguracaoVotacao,
  agora: number,
): ItemVerificacao[] {
  const { inicioVotacao: inicio, fimVotacao: fim } = horarios;
  const iniciada = (atual.situacao === "aberto" || atual.situacao === "pausado") && atual.inicioVotacao > 0 && agora >= atual.inicioVotacao;
  const erroHorario = !inicio || !fim ? "Informe o início e o encerramento."
    : fim <= inicio ? "O encerramento deve ser posterior ao início."
    : fim <= agora ? "O encerramento deve estar no futuro."
    : iniciada && inicio !== atual.inicioVotacao ? "A votação já começou: o horário de início não pode mais ser alterado."
    : "";
  const categorias = d.categorias.filter((c) => c.eventoId === d.edicaoId && c.ativa &&
    d.configuracao.categoriasPorCursoTurno?.[`${c.cursoId}_${c.turnoId}`] === c.id);
  const equipes = d.equipes.filter((e) => e.eventoId === d.edicaoId && e.ativa);
  const elegiveis = equipes.filter((e) => equipeElegivel(e, d));
  const obrigatoriasVazias = d.categorias.filter((c) => c.eventoId === d.edicaoId && c.ativa && c.obrigatoria &&
    !elegiveis.some((e) => e.categoriaId === c.id));
  const nome = (c: Categoria) => `${d.cursos.find((x) => x.id === c.cursoId)?.nome || c.cursoId} · ${d.turnos.find((x) => x.id === c.turnoId)?.nome || c.turnoId}`;
  // Associação desativada de propósito (false) não é pendência: as equipes apenas deixam de receber votos.
  const desativada = (e: Equipe) => d.configuracao.associacoes?.[e.predioId]?.[e.categoriaId] === false;
  const semAssociacao = equipes.filter((e) => !equipeElegivel(e, d) && !desativada(e));
  const foraDaVotacao = equipes.filter(desativada).length;
  return [
    { id: "horarios", titulo: "Horários válidos", aprovado: !erroHorario, detalhe: erroHorario || "Período coerente no fuso America/Sao_Paulo." },
    { id: "categorias", titulo: "Categorias disponíveis", aprovado: categorias.length > 0,
      detalhe: categorias.length ? `${categorias.length} categorias configuradas.` : "Associe cursos e turnos aos prédios." },
    { id: "equipes", titulo: "Equipes cadastradas", aprovado: elegiveis.length > 0,
      detalhe: elegiveis.length ? `${elegiveis.length} projetos aptos a receber votos.` : "Cadastre ao menos uma equipe ativa." },
    { id: "obrigatorias", titulo: "Categorias obrigatórias com projetos", aprovado: obrigatoriasVazias.length === 0,
      detalhe: obrigatoriasVazias.length ? `Sem projetos: ${obrigatoriasVazias.map(nome).join(", ")}.` : "Todas atendidas." },
    { id: "associacoes", titulo: "Associações entre prédios, cursos e turnos", aprovado: semAssociacao.length === 0,
      detalhe: semAssociacao.length ? `${semAssociacao.length} equipes ativas sem associação válida: ${semAssociacao.slice(0, 3).map((e) => e.nomeProjeto).join(", ")}${semAssociacao.length > 3 ? "…" : ""}.` : foraDaVotacao ? `Todas as associações ativas estão válidas; ${foraDaVotacao} ${foraDaVotacao === 1 ? "equipe está" : "equipes estão"} em associações desativadas e não recebem votos.` : "Todas as equipes ativas estão associadas." },
  ];
}
