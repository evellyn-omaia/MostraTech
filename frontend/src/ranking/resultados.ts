import type { Categoria, Curso, Equipe, Predio, Turno, Voto } from "../tipos";
import type { ResumoRanking } from "../contratos/mostra";
export function somarResumos(lotes: Record<string, ResumoRanking> | null) {
  const total: ResumoRanking = {
    revisao: 0,
    pessoas: 0,
    votos: 0,
    pessoasPorPredio: {},
    equipes: {},
  };
  for (const lote of Object.values(lotes || {})) {
    total.pessoas += lote.pessoas || 0;
    total.votos += lote.votos || 0;
    for (const [predio, quantidade] of Object.entries(
      lote.pessoasPorPredio || {},
    ))
      total.pessoasPorPredio[predio] =
        (total.pessoasPorPredio[predio] || 0) + quantidade;
    for (const [id, contagem] of Object.entries(lote.equipes || {})) {
      const anterior = total.equipes[id] || {
        publico: 0,
        professor: 0,
        categoriaId: contagem.categoriaId,
        predioId: contagem.predioId,
      };
      total.equipes[id] = {
        ...anterior,
        publico: anterior.publico + contagem.publico,
        professor: anterior.professor + contagem.professor,
      };
    }
  }
  return total;
}
export function classificar(equipes: Equipe[], resumo: ResumoRanking) {
  const votos = (id: string) =>
    (resumo.equipes[id]?.publico || 0) + (resumo.equipes[id]?.professor || 0);
  const total = equipes.reduce((s, e) => s + votos(e.id), 0);
  return equipes
    .map((e) => ({
      ...e,
      total: votos(e.id),
      publico: resumo.equipes[e.id]?.publico || 0,
      professor: resumo.equipes[e.id]?.professor || 0,
      posicao: 1 + equipes.filter((o) => votos(o.id) > votos(e.id)).length,
      percentual: total ? (votos(e.id) / total) * 100 : 0,
      empate:
        total > 0 &&
        equipes.filter((o) => votos(o.id) === votos(e.id)).length > 1,
    }))
    .sort((a, b) => b.total - a.total);
}
export function gerarCsv(
  categorias: Categoria[],
  equipes: Equipe[],
  resumo: ResumoRanking,
  cursos: Curso[],
  turnos: Turno[],
  predios: Predio[],
) {
  const linhas: unknown[][] = [
    [
      "Curso",
      "Turno",
      "Prédio",
      "Projeto",
      "Votos",
      "Percentual",
      "Classificação",
      "Público",
      "Professores",
      "Empate",
    ],
  ];
  for (const categoria of categorias)
    for (const e of classificar(
      equipes.filter((e) => e.categoriaId === categoria.id),
      resumo,
    ))
      linhas.push([
        cursos.find((c) => c.id === categoria.cursoId)?.nome,
        turnos.find((t) => t.id === categoria.turnoId)?.nome,
        predios.find((p) => p.id === e.predioId)?.nome,
        e.nomeProjeto,
        e.total,
        e.percentual.toFixed(2),
        e.total > 0 ? e.posicao : "Aguardando votação",
        e.publico,
        e.professor,
        e.empate ? "Sim" : "Não",
      ]);
  const escapar = (v: unknown) =>
    '"' +
    String(v ?? "")
      .replace(/^(\s*[=+@\-\t\r])/u, "'$1")
      .replaceAll('"', '""') +
    '"';
  return "\ufeff" + linhas.map((l) => l.map(escapar).join(";")).join("\r\n");
}
export function baixarCsv(conteudo: string) {
  const url = URL.createObjectURL(
    new Blob([conteudo], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "amostratec-resultados.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function agregarVotos(
  registros: Record<string, Record<string, Voto>> | null,
  equipes: Equipe[],
): ResumoRanking {
  const resumo: ResumoRanking = {
    revisao: 0,
    pessoas: 0,
    votos: 0,
    pessoasPorPredio: {},
    equipes: {},
  };
  const porId = new Map(equipes.map((e) => [e.id, e]));
  for (const categorias of Object.values(registros || {})) {
    const predios = new Set<string>();
    let votou = false;
    for (const voto of Object.values(categorias)) {
      const equipe = porId.get(voto.equipeId);
      if (!equipe || !["publico", "professor"].includes(voto.perfilVotante))
        continue;
      const contagem = (resumo.equipes[equipe.id] ||= {
        publico: 0,
        professor: 0,
        categoriaId: equipe.categoriaId,
        predioId: equipe.predioId,
      });
      contagem[voto.perfilVotante]++;
      resumo.votos++;
      votou = true;
      predios.add(equipe.predioId);
    }
    if (votou) resumo.pessoas++;
    for (const predio of predios)
      resumo.pessoasPorPredio[predio] =
        (resumo.pessoasPorPredio[predio] || 0) + 1;
  }
  return resumo;
}
