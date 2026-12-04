import { describe, expect, it } from "vitest";
import { categoriasElegiveis } from "../votacao/progresso";
const categoria = { id: "mecanica_tarde", eventoId: "amostratec", cursoId: "mecanica", turnoId: "tarde", ativa: true, obrigatoria: false };
const equipe = { id: "a", eventoId: "amostratec", categoriaId: categoria.id, predioId: "automotiva", ativa: true, nomeProjeto: "Projeto", descricao: "", fotoUrl: "", criadoEm: 1, atualizadoEm: 1 };
function mostra() { return {
  categorias: [categoria], equipes: [equipe], cursos: [{ id: "mecanica", nome: "Mecânica", ativo: true }],
  turnos: [{ id: "tarde", nome: "Tarde", ativo: true, descricao: "" }],
  predios: [{ id: "automotiva", nome: "Automotiva", ativo: true }, { id: "mecatronica", nome: "Mecatrônica", ativo: true }],
  configuracao: { associacoes: { automotiva: { mecanica_tarde: true }, mecatronica: { mecanica_tarde: true } }, categoriasPorCursoTurno: { mecanica_tarde: categoria.id } },
}; }
describe("Categorias necessárias", () => {
  it("conta curso/turno uma vez nos dois prédios", () => {
    const m = mostra(); m.equipes.push({ ...equipe, id: "b", predioId: "mecatronica" });
    expect(categoriasElegiveis(m)).toHaveLength(1);
    m.categorias.push({ ...categoria, id: "duplicada" });
    expect(categoriasElegiveis(m).map(c => c.id)).toEqual([categoria.id]);
  });
  it("ignora categorias vazias, inativas e associações inválidas", () => {
    const m = mostra(); m.equipes = [];
    expect(categoriasElegiveis(m)).toHaveLength(0);
    m.equipes.push({ ...equipe, ativa: false });
    expect(categoriasElegiveis(m)).toHaveLength(0);
    m.equipes[0].ativa = true; m.configuracao.associacoes.automotiva.mecanica_tarde = false;
    expect(categoriasElegiveis(m)).toHaveLength(0);
  });
  it("recalcula quando uma categoria recebe equipe elegível", () => {
    const m = mostra(); m.equipes = [];
    expect(categoriasElegiveis(m)).toHaveLength(0);
    m.equipes.push(equipe);
    expect(categoriasElegiveis(m)).toHaveLength(1);
    m.cursos[0].ativo = false;
    expect(categoriasElegiveis(m)).toHaveLength(0);
  });
});
