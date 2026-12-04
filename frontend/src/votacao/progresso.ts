import type { Categoria, Curso, Equipe, Predio, Turno } from "../tipos";
import type { ConfiguracaoMostra } from "../contratos/mostra";
export function categoriasElegiveis(mostra: {
  categorias: Categoria[]; equipes: Equipe[]; cursos: Curso[]; turnos: Turno[]; predios: Predio[];
  configuracao: ConfiguracaoMostra;
}) {
  const unicas = new Set<string>();
  return mostra.categorias.filter(c => {
    const chave = `${c.cursoId}_${c.turnoId}`;
    const canonica = mostra.configuracao.categoriasPorCursoTurno?.[chave];
    if (!c.ativa || canonica !== c.id || unicas.has(chave) ||
        !mostra.cursos.some(x => x.id === c.cursoId && x.ativo) ||
        !mostra.turnos.some(x => x.id === c.turnoId && x.ativo) ||
        !mostra.equipes.some(e => e.ativa && e.categoriaId === c.id &&
          mostra.predios.some(p => p.id === e.predioId && p.ativo) &&
          mostra.configuracao.associacoes?.[e.predioId]?.[c.id] === true)) return false;
    unicas.add(chave);
    return true;
  });
}
