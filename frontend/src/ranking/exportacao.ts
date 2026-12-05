// Exportação de resultados: dados puros e compartilhados por XLSX, PDF e CSV.
// Usa a mesma classificação do Dashboard (classificar) e nunca inclui dados de eleitores:
// somente projetos, categorias e contagens agregadas.
import type { Categoria, Curso, Equipe, Predio, Turno, Voto } from "../tipos";
import type { ConfiguracaoVotacao, EstadoVotacao, ResumoRanking } from "../contratos/mostra";
import { estadoVotacao } from "../contratos/mostra";
import { agregarVotos, classificar, gerarCsv } from "./resultados";
import type { ModalidadeRanking } from "./resultados";
export type EscopoExportacao = "todos" | "filtrados";
export interface FiltrosExportacao { predioId: string; cursoId: string; turnoId: string; modalidade: ModalidadeRanking }
export interface DadosExportacao {
  categorias: Categoria[]; equipes: Equipe[]; cursos: Curso[]; turnos: Turno[]; predios: Predio[];
  resumo: ResumoRanking;
  // Votos brutos só são usados para recalcular os indicadores do recorte filtrado (nada é exportado por eleitor).
  registros: Record<string, Record<string, Voto>> | null;
  votacao: ConfiguracaoVotacao;
  agora: number;
}
export interface LinhaResultado {
  predio: string; curso: string; turno: string; colocacao: number | null; projeto: string;
  votos: number; percentual: number; empate: boolean; lider: boolean;
}
export interface SecaoCategoria { curso: string; turno: string; total: number; projetos: number; lideres: string[]; linhas: LinhaResultado[] }
export interface ModalidadeRelatorio { id: ModalidadeRanking; nome: string; secoes: SecaoCategoria[] }
export interface Relatorio {
  titulo: string; emissao: string; situacao: string; parcial: boolean; escopo: EscopoExportacao; filtros: string[];
  indicadores: { equipes: number; votantes: number; votos: number; votosPublico: number; votosProfessor: number; votantesPublico: number; votantesProfessor: number };
  modalidades: ModalidadeRelatorio[];
}
export const TITULO_RELATORIO = "Mostra Técnica — Relatório de resultados";
export const NOMES_MODALIDADE: Record<ModalidadeRanking, string> = { geral: "Classificação geral", publico: "Júri Popular", professor: "Júri dos Professores" };
const ROTULOS_ESTADO: Record<EstadoVotacao, string> = {
  planejamento: "Não agendada", agendada: "Agendada", aberta: "Aberta", pausada: "Pausada", encerrada: "Encerrada",
};
const ORDEM_TURNO = ["tarde", "noite"];
export function formatarEmissao(instante: number) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(instante);
}
const nomePredio = (predios: Predio[], id: string) => (predios.find((p) => p.id === id)?.nome || id).replace(/^Prédio\s+/, "");
// Categorias com projetos, na mesma ordem do Dashboard (turno, depois curso).
function categoriasOrdenadas(d: DadosExportacao, escopo: EscopoExportacao, f: FiltrosExportacao) {
  const ordemCurso = (id: string) => { const i = d.cursos.findIndex((c) => c.id === id); return i < 0 ? 999 : i; };
  const ordemTurno = (id: string) => { const i = ORDEM_TURNO.indexOf(id); return i < 0 ? 99 : i; };
  return d.categorias
    .filter((c) => d.equipes.some((e) => e.categoriaId === c.id))
    .filter((c) => escopo === "todos" || ((!f.cursoId || c.cursoId === f.cursoId) && (!f.turnoId || c.turnoId === f.turnoId)))
    .sort((a, b) => ordemTurno(a.turnoId) - ordemTurno(b.turnoId) || ordemCurso(a.cursoId) - ordemCurso(b.cursoId) || a.id.localeCompare(b.id));
}
export function montarRelatorio(d: DadosExportacao, escopo: EscopoExportacao, f: FiltrosExportacao): Relatorio {
  const estado = estadoVotacao(d.votacao, d.agora);
  const categorias = categoriasOrdenadas(d, escopo, f);
  const predioFiltro = escopo === "filtrados" ? f.predioId : "";
  const ids = escopo === "filtrados" ? [f.modalidade] : (["geral", "publico", "professor"] as ModalidadeRanking[]);
  const modalidades = ids.map((id) => ({ id, nome: NOMES_MODALIDADE[id], secoes: categorias.map((c): SecaoCategoria => {
    const curso = d.cursos.find((x) => x.id === c.cursoId)?.nome || c.cursoId;
    const turno = d.turnos.find((x) => x.id === c.turnoId)?.nome || c.turnoId;
    // Classificação e percentuais consideram a categoria completa, como no Dashboard; o filtro de prédio só oculta linhas.
    const todas = classificar(d.equipes.filter((e) => e.categoriaId === c.id), d.resumo, id);
    const total = todas.reduce((s, e) => s + e.votosModalidade, 0);
    const linhas = todas.filter((e) => !predioFiltro || e.predioId === predioFiltro).map((e) => ({
      predio: nomePredio(d.predios, e.predioId), curso, turno, colocacao: e.votosModalidade > 0 ? e.posicao : null,
      projeto: e.nomeProjeto, votos: e.votosModalidade, percentual: e.percentual / 100, empate: e.empate,
      lider: e.posicao === 1 && e.votosModalidade > 0,
    }));
    return { curso, turno, total, projetos: todas.length, lideres: todas.filter((e) => e.posicao === 1 && e.votosModalidade > 0).map((e) => e.nomeProjeto), linhas };
  }).filter((s) => s.linhas.length > 0) }));
  // Indicadores do recorte: mesma regra do Dashboard (votos das equipes exibidas).
  const equipes = d.equipes.filter((e) => categorias.some((c) => c.id === e.categoriaId) && (!predioFiltro || e.predioId === predioFiltro));
  const ind = escopo === "todos" ? d.resumo : agregarVotos(d.registros, equipes);
  const filtros = escopo === "todos" ? ["Todos os resultados"] : [
    `Prédio: ${f.predioId ? nomePredio(d.predios, f.predioId) : "todos"}`,
    `Curso: ${f.cursoId ? d.cursos.find((c) => c.id === f.cursoId)?.nome || f.cursoId : "todos"}`,
    `Turno: ${f.turnoId ? d.turnos.find((t) => t.id === f.turnoId)?.nome || f.turnoId : "todos"}`,
    `Modalidade: ${NOMES_MODALIDADE[f.modalidade]}`,
  ];
  return {
    titulo: TITULO_RELATORIO, emissao: formatarEmissao(d.agora), situacao: ROTULOS_ESTADO[estado], parcial: estado !== "encerrada", escopo, filtros,
    indicadores: { equipes: escopo === "todos" ? d.equipes.length : equipes.length, votantes: ind.pessoas, votos: ind.votos,
      votosPublico: ind.votosPublico, votosProfessor: ind.votosProfessor, votantesPublico: ind.pessoasPublico, votantesProfessor: ind.pessoasProfessor },
    modalidades,
  };
}
// CSV preservado (mesmas colunas e proteções); o recorte filtrado reduz categorias e linhas.
export function gerarCsvExportacao(d: DadosExportacao, escopo: EscopoExportacao, f: FiltrosExportacao) {
  const categorias = categoriasOrdenadas(d, escopo, f);
  return gerarCsv(categorias, d.equipes, d.resumo, d.cursos, d.turnos, d.predios, escopo === "filtrados" ? f.predioId : "");
}
export function nomeArquivo(escopo: EscopoExportacao, extensao: "xlsx" | "pdf" | "csv") {
  return `amostratec-resultados${escopo === "filtrados" ? "-filtrados" : ""}.${extensao}`;
}
export function baixarArquivo(conteudo: BlobPart, tipo: string, nome: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const link = document.createElement("a");
  link.href = url; link.download = nome; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
