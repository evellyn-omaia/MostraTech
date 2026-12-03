import test from "node:test";
import assert from "node:assert/strict";
import { prepararMigracao } from "../scripts/preparar-migracao.mjs";
test("migração aditiva preserva backup e reutiliza IDs legados", () => {
  const dados = {
    eventos: { legado: { inicioVotacao: 1, fimVotacao: 2 } },
    cursos: { mecanica: {} },
    turnos: { tarde: {} },
    categorias: {
      antiga: {
        id: "antiga",
        eventoId: "legado",
        cursoId: "mecanica",
        turnoId: "tarde",
      },
    },
  };
  const antes = structuredClone(dados);
  const patch = prepararMigracao(dados);
  assert.equal(patch["configuracoes/mostra/edicaoId"], "legado");
  assert.equal(
    patch["configuracoes/legado/categoriasPorCursoTurno/mecanica_tarde"],
    "antiga",
  );
  assert.equal(patch["configuracoes/legado/votacao"].situacao, "pausado");
  assert.deepEqual(dados, antes);
  for (const [caminho, valor] of Object.entries(patch)) {
    const partes = caminho.split("/");
    let alvo = dados;
    for (const parte of partes.slice(0, -1)) alvo = alvo[parte] ||= {};
    alvo[partes.at(-1)] = valor;
  }
  assert.deepEqual(prepararMigracao(dados), {});
});
test("migração recusa ambiguidade e inconsistência sem escolher ou mover votos", () => {
  assert.throws(() => prepararMigracao({ eventos: { a: {}, b: {} } }));
  const categoria = {
    eventoId: "amostratec",
    cursoId: "mecanica",
    turnoId: "tarde",
  };
  assert.throws(() =>
    prepararMigracao({
      cursos: { mecanica: {} },
      turnos: { tarde: {} },
      categorias: {
        a: { ...categoria, id: "a" },
        b: { ...categoria, id: "b" },
      },
    }),
  );
  assert.throws(() =>
    prepararMigracao({
      votos: {
        amostratec: { pessoa: { ausente: { equipeId: "inexistente" } } },
      },
    }),
  );
});
