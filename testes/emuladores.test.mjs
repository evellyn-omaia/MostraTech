import test from "node:test";
import assert from "node:assert/strict";
// Este arquivo somente acessa emuladores locais em namespace demo dedicado.
const habilitado =
  process.env.FIREBASE_EMULATOR_HUB &&
  process.env.FIREBASE_DATABASE_EMULATOR_HOST;
const projeto = "demo-amostratec-test";
const database = `http://127.0.0.1:9000`;
const auth = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1";
async function db(
  caminho,
  { method = "GET", body, token, operador = false } = {},
) {
  return fetch(
    `${database}/${caminho}.json?ns=${projeto}-default-rtdb${token ? "&auth=" + encodeURIComponent(token) : ""}`,
    {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(operador ? { Authorization: "Bearer owner" } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  );
}
async function criarConta(nome) {
  const resposta = await fetch(`${auth}/accounts:signUp?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: `${nome}-${Date.now()}@example.test`,
      password: "senha-teste-123",
      returnSecureToken: true,
    }),
  });
  assert.equal(resposta.status, 200);
  return resposta.json();
}
async function chamar(nome, dados, token) {
  return fetch(`http://127.0.0.1:5001/${projeto}/us-central1/${nome}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ data: dados }),
  });
}
test(
  "integração Authentication + Rules + Functions (somente Emulator Suite)",
  { skip: !habilitado, timeout: 60000 },
  async (t) => {
    assert.match(
      process.env.FIREBASE_DATABASE_EMULATOR_HOST,
      /^(127\.0\.0\.1|localhost):9000$/,
    );
    const publico = await criarConta("publico"),
      professor = await criarConta("professor"),
      admin = await criarConta("admin");
    const agora = Date.now();
    const fixture = {
      usuarios: {
        [publico.localId]: {
          id: publico.localId,
          perfil: "publico",
          ativo: true,
        },
        [professor.localId]: {
          id: professor.localId,
          perfil: "professor",
          ativo: true,
        },
        [admin.localId]: {
          id: admin.localId,
          perfil: "administrador",
          ativo: true,
        },
      },
      predios: {
        mecatronica: { id: "mecatronica", nome: "Mecatrônica", ativo: true },
      },
      cursos: { mecanica: { id: "mecanica", nome: "Mecânica", ativo: true } },
      turnos: { tarde: { id: "tarde", nome: "Tarde", ativo: true } },
      categorias: {
        categoria: {
          id: "categoria",
          eventoId: "amostratec",
          cursoId: "mecanica",
          turnoId: "tarde",
          ativa: true,
        },
      },
      equipes: {
        equipe: {
          id: "equipe",
          eventoId: "amostratec",
          categoriaId: "categoria",
          predioId: "mecatronica",
          nomeProjeto: "Projeto de teste",
          descricao: "Somente emulador",
          fotoUrl: "",
          ativa: true,
        },
      },
      configuracoes: {
        amostratec: {
          associacoes: { mecatronica: { categoria: true } },
          votacao: {
            situacao: "aberto",
            regrasConfirmadas: true,
            inicioVotacao: agora - 60000,
            fimVotacao: agora + 600000,
          },
        },
      },
    };
    assert.equal(
      (await db("", { method: "PUT", body: fixture, operador: true })).status,
      200,
    );
    await t.test("login inválido e login válido", async () => {
      const invalido = await fetch(
        `${auth}/accounts:signInWithPassword?key=fake`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: publico.email,
            password: "incorreta",
            returnSecureToken: true,
          }),
        },
      );
      assert.equal(invalido.status, 400);
      const valido = await fetch(
        `${auth}/accounts:signInWithPassword?key=fake`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: publico.email,
            password: "senha-teste-123",
            returnSecureToken: true,
          }),
        },
      );
      assert.equal(valido.status, 200);
    });
    await t.test("cliente não muda perfil, ranking ou votos", async () => {
      for (const caminho of [
        `usuarios/${publico.localId}/perfil`,
        "rankings/amostratec",
        "resumos/amostratec",
        "votos/amostratec",
      ]) {
        const r = await db(caminho, {
          method: "PUT",
          body: "administrador",
          token: publico.idToken,
        });
        assert.ok([401, 403].includes(r.status));
      }
    });
    await t.test(
      "público não lê dados de outro eleitor nem resumos administrativos",
      async () => {
        for (const caminho of [
          `usuarios/${admin.localId}`,
          "resumos/amostratec",
          "usuarios",
        ])
          assert.ok(
            [401, 403].includes(
              (await db(caminho, { token: publico.idToken })).status,
            ),
          );
      },
    );
    await t.test("professor não remove equipes", async () => {
      const r = await chamar(
        "administrar",
        { operacao: "removerEquipe", id: "equipe" },
        professor.idToken,
      );
      assert.equal(r.status, 403);
    });
    await t.test(
      "requisições simultâneas da mesma conta mantêm um voto imutável",
      async () => {
        const respostas = await Promise.all(
          Array.from({ length: 10 }, () =>
            chamar(
              "registrarVoto",
              { categoriaId: "categoria", equipeId: "equipe" },
              publico.idToken,
            ),
          ),
        );
        assert.ok(respostas.every((r) => r.ok));
        const voto = await (
          await db(`votos/amostratec/${publico.localId}/categoria`, {
            token: publico.idToken,
          })
        ).json();
        assert.equal(voto.equipeId, "equipe");
        assert.equal(
          (
            await chamar(
              "registrarVoto",
              { categoriaId: "categoria", equipeId: "outra" },
              publico.idToken,
            )
          ).status,
          409,
        );
      },
    );
    await t.test(
      "reconciliação e projeção administrativa preservam contagem",
      async () => {
        assert.ok(
          (
            await chamar(
              "registrarVoto",
              { categoriaId: "categoria", equipeId: "equipe" },
              professor.idToken,
            )
          ).ok,
        );
        assert.ok((await chamar("reconciliarRanking", {}, admin.idToken)).ok);
        const resumos = await (
          await db("resumos/amostratec", { token: admin.idToken })
        ).json();
        assert.equal(
          Object.values(resumos).reduce((s, r) => s + r.pessoas, 0),
          2,
        );
        assert.equal(
          Object.values(resumos).reduce((s, r) => s + r.votos, 0),
          2,
        );
      },
    );
  },
);
