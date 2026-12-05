import { describe, expect, it } from "vitest";
import {
  agregarVotos,
  classificar,
  gerarCsv,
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
const resumo = agregarVotos({
  publico: { categoria: { equipeId: "a", perfilVotante: "publico" } as Voto },
  professor: { categoria: { equipeId: "b", perfilVotante: "professor" } as Voto },
}, equipes);

describe("Contratos e resultados", () => {
  it('classificações popular e docente independentes, sem pesos e com empate geral',()=>{
    const voto=(equipeId:string,perfilVotante:string)=>({equipeId,perfilVotante}) as Voto;
    const r=agregarVotos({p1:{c:voto('a','publico')},p2:{c:voto('a','publico')},d1:{c:voto('a','professor')},d2:{c:voto('b','professor')},d3:{c:voto('b','professor')},d4:{c:voto('b','professor')}},equipes);
    expect(classificar(equipes,r).map(e=>[e.posicao,e.percentual,e.empate])).toEqual([[1,50,true],[1,50,true]]);
    expect(classificar(equipes,r,'publico')[0]).toMatchObject({id:'a',posicao:1,percentual:100,votosModalidade:2,total:3});
    expect(classificar(equipes,r,'professor')[0]).toMatchObject({id:'b',posicao:1,percentual:75,votosModalidade:3,total:3});
  });
  it('cada UID conta uma vez por perfil histórico; categorias nunca compartilham denominador',()=>{
    const projetos=[...equipes,{...equipes[0],id:'c',categoriaId:'outra',ativa:false}];
    const r=agregarVotos({mesmaPessoa:{c1:{equipeId:'a',perfilVotante:'publico'} as Voto,c2:{equipeId:'c',perfilVotante:'publico'} as Voto,c3:{equipeId:'b',perfilVotante:'professor'} as Voto}},projetos);
    expect(r).toMatchObject({pessoas:1,pessoasPublico:1,pessoasProfessor:1,votosPublico:2,votosProfessor:1,votos:3});
    expect(classificar(projetos,r).find(e=>e.id==='c')).toMatchObject({ativa:false,posicao:1,percentual:100});
  });
  it('não atribui perfil arbitrário a votos antigos e preserva-os no total geral',()=>{
    const r=agregarVotos({legado:{c:{equipeId:'a'} as Voto}},equipes);
    expect(r).toMatchObject({votos:1,votosSemPerfil:1,votosPublico:0,votosProfessor:0});
    expect(classificar(equipes,r)[0]).toMatchObject({total:1,percentual:100});
    expect(classificar(equipes,r,'professor').every(e=>e.votosModalidade===0 && !e.empate)).toBe(true);
  });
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
    expect(csv).toContain("Votos dos professores");
    expect(csv).not.toContain("usuarioId");
    expect(csv).not.toContain("email");
  });
});
