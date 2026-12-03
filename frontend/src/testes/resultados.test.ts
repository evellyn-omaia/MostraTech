import { describe, expect, it } from "vitest";
import {
  agregarVotos,
  classificar,
  gerarCsv,
  somarResumos,
} from "../ranking/resultados";
import {
  configuracaoVotacao,
  resolverEdicao,
  votacaoAberta,
} from "../contratos/mostra";
import type { Equipe } from "../tipos";
import type { Voto } from "../tipos";
const equipes: Equipe[] = [
  {
    id: "a",
    nomeProjeto: "=FORMULA",
    descricao: "",
    categoriaId: "categoria",
    predioId: "mecatronica",
    eventoId: "amostratec",
    ativa: true,
    fotoUrl: "",
    criadoEm: 0,
    atualizadoEm: 0,
  },
  {
    id: "b",
    nomeProjeto: "Projeto B",
    descricao: "",
    categoriaId: "categoria",
    predioId: "automotiva",
    eventoId: "amostratec",
    ativa: true,
    fotoUrl: "",
    criadoEm: 0,
    atualizadoEm: 0,
  },
];
const resumo = somarResumos({
  "0": {
    revisao: 1,
    pessoas: 2,
    votos: 2,
    pessoasPorPredio: { mecatronica: 1, automotiva: 1 },
    equipes: {
      a: {
        publico: 1,
        professor: 0,
        categoriaId: "categoria",
        predioId: "mecatronica",
      },
      b: {
        publico: 0,
        professor: 1,
        categoriaId: "categoria",
        predioId: "automotiva",
      },
    },
  },
});
describe("Contratos e resultados", () => {
  it("votos originais contam pessoas distintas uma vez e preservam perfis", () => {
    const voto = (equipeId: string, perfilVotante = "publico") =>
      ({ equipeId, perfilVotante }) as Voto;
    const total = agregarVotos(
      {
        pessoa: { c1: voto("a"), c2: voto("b") },
        docente: { c1: voto("a", "professor") },
      },
      equipes,
    );
    expect(total.pessoas).toBe(2);
    expect(total.votos).toBe(3);
    expect(total.pessoasPorPredio).toEqual({ mecatronica: 2, automotiva: 1 });
    expect(total.equipes.a).toMatchObject({ publico: 1, professor: 1 });
    expect(agregarVotos(null, [])).toMatchObject({ pessoas: 0, votos: 0 });
  });
  it("resolve edição vazia e legada em um único mecanismo", () => {
    expect(resolverEdicao(null, null)).toBe("amostratec");
    expect(resolverEdicao(null, { anterior: {} })).toBe("anterior");
    expect(resolverEdicao({ edicaoId: "fixa" }, { a: {}, b: {} })).toBe("fixa");
    expect(() => resolverEdicao(null, { a: {}, b: {} })).toThrow();
  });
  it("ausência de configuração fecha somente a votação", () => {
    expect(votacaoAberta(configuracaoVotacao(null), Date.now())).toBe(false);
  });
  it("empate mantém mesma posição e percentual sem desempate arbitrário", () => {
    const resultado = classificar(equipes, resumo);
    expect(resultado.map((e) => e.posicao)).toEqual([1, 1]);
    expect(resultado.every((e) => e.empate && e.percentual === 50)).toBe(true);
  });
  it("CSV separa perfis, protege fórmulas e não exporta dados pessoais", () => {
    const csv = gerarCsv(
      [
        {
          id: "categoria",
          eventoId: "amostratec",
          cursoId: "mecanica",
          turnoId: "tarde",
          ativa: true,
          obrigatoria: false,
        },
      ],
      equipes,
      resumo,
      [{ id: "mecanica", nome: "Mecânica", ativo: true }],
      [{ id: "tarde", nome: "Tarde", descricao: "", ativo: true }],
      [
        { id: "mecatronica", nome: "Mecatrônica", ativo: true },
        { id: "automotiva", nome: "Automotiva", ativo: true },
      ],
    );
    expect(csv.startsWith("\ufeff")).toBe(true);
    expect(csv).toContain("'=FORMULA");
    expect(csv).toContain("Professores");
    expect(csv).not.toContain("usuarioId");
    expect(csv).not.toContain("email");
  });
});
