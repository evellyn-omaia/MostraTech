import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const fonte = readFileSync(
  new URL("../functions/lib/index.js", import.meta.url),
  "utf8",
);
function ambiente() {
  const dados = new Map();
  const agora = Date.now();
  dados.set("usuarios/visitante", { ativo: true, perfil: "publico" });
  dados.set("eventos/evento", {
    situacao: "aberto",
    inicioVotacao: agora - 10000,
    fimVotacao: agora + 100000,
  });
  dados.set("categorias/categoria", { ativa: true, eventoId: "evento" });
  dados.set("equipes/equipe", {
    ativa: true,
    eventoId: "evento",
    categoriaId: "categoria",
    predioId: "predio",
  });
  dados.set("configuracoes/evento", {
    regrasConfirmadas: true,
    associacoes: { predio: { categoria: true } },
  });
  const banco = {
    ref(caminho) {
      return {
        get: async () => ({ val: () => dados.get(caminho) || null }),
        transaction: async (atualizar) => {
          const atual = dados.get(caminho) || null;
          const novo = atualizar(atual);
          if (novo !== undefined) dados.set(caminho, novo);
          return {
            committed: novo !== undefined,
            snapshot: { val: () => dados.get(caminho) || null },
          };
        },
        set: async (v) => dados.set(caminho, v),
      };
    },
  };
  class HttpsError extends Error {
    constructor(code, mensagem) {
      super(mensagem);
      this.code = code;
    }
  }
  const exports = {};
  vm.runInNewContext(fonte, {
    exports,
    require: (nome) =>
      nome === "firebase-admin/app"
        ? { initializeApp() {} }
        : nome === "firebase-admin/database"
          ? { getDatabase: () => banco }
          : nome === "firebase-functions/v2/https"
            ? { HttpsError, onCall: (f) => f }
            : { onValueCreated: (_p, f) => f },
  });
  return {
    dados,
    api: exports,
    votar: (
      dadosVoto = {
        eventoId: "evento",
        categoriaId: "categoria",
        equipeId: "equipe",
      },
      uid = "visitante",
    ) => exports.registrarVoto({ auth: uid ? { uid } : null, data: dadosVoto }),
  };
}
test("voto confirmado permanece imutável e repetição é idempotente", async () => {
  const a = ambiente();
  await a.votar();
  await a.votar();
  assert.equal(
    a.dados.get("votos/evento/visitante/categoria").equipeId,
    "equipe",
  );
  await assert.rejects(
    a.votar({
      eventoId: "evento",
      categoriaId: "categoria",
      equipeId: "outra",
    }),
    { code: "already-exists" },
  );
});
for (const quantidade of [100, 500, 1000])
  test(`${quantidade} requisições concorrentes da mesma conta geram uma entrada (simulação)`, async () => {
    const a = ambiente();
    await Promise.all(Array.from({ length: quantidade }, () => a.votar()));
    assert.equal(
      [...a.dados.keys()].filter((k) => k.startsWith("votos/")).length,
      1,
    );
  });
test("bloqueia usuário sem autenticação, inativo e administrador", async () => {
  const a = ambiente();
  await assert.rejects(a.votar(undefined, ""), { code: "unauthenticated" });
  a.dados.set("usuarios/visitante", { ativo: false, perfil: "publico" });
  await assert.rejects(a.votar(), { code: "permission-denied" });
  a.dados.set("usuarios/visitante", { ativo: true, perfil: "administrador" });
  await assert.rejects(a.votar(), { code: "permission-denied" });
});
test("bloqueia evento fechado, regras pendentes e equipe incompatível", async () => {
  for (const [caminho, valor] of [
    ["eventos/evento", { situacao: "encerrado" }],
    ["configuracoes/evento", { regrasConfirmadas: false }],
    ["equipes/equipe", { ativa: true, categoriaId: "outra" }],
  ]) {
    const a = ambiente();
    a.dados.set(caminho, valor);
    await assert.rejects(a.votar(), { code: "failed-precondition" });
  }
});
test("professor pode votar sem restrição de orientação", async () => {
  const a = ambiente();
  a.dados.set("usuarios/visitante", { ativo: true, perfil: "professor" });
  await a.votar();
  assert.equal(
    a.dados.get("votos/evento/visitante/categoria").perfilVotante,
    "professor",
  );
});
test("reexecução de agregador não duplica votos", async () => {
  const a = ambiente();
  const evento = {
    params: { eventoId: "evento", categoriaId: "categoria", uid: "visitante" },
    data: { val: () => ({ equipeId: "equipe", perfilVotante: "publico" }) },
  };
  await a.api.agregarVoto(evento);
  await a.api.agregarVoto(evento);
  assert.equal(
    [...a.dados.keys()].filter((k) => k.startsWith("rankings/")).length,
    1,
  );
});
test("identificadores maliciosos são rejeitados", async () => {
  const a = ambiente();
  await assert.rejects(
    a.votar({
      eventoId: "../outro",
      categoriaId: "categoria",
      equipeId: "equipe",
    }),
    { code: "invalid-argument" },
  );
});
