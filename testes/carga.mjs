// Carga real SOMENTE contra Emulator Suite local, nunca contra produção.
import assert from "node:assert/strict";
if (
  !process.env.FIREBASE_EMULATOR_HUB ||
  !process.env.FIREBASE_DATABASE_EMULATOR_HOST
)
  throw Error("Execute pelo Firebase emulators:exec.");
assert.match(
  process.env.FIREBASE_DATABASE_EMULATOR_HOST,
  /^(localhost|127\.0\.0\.1):9000$/,
);
const quantidade = Number(process.argv[2] || 100);
if (![100, 500, 1000].includes(quantidade))
  throw Error("Use 100, 500 ou 1000.");
const projeto = "demo-amostratec-test";
const db = (caminho, body) =>
  fetch(`http://127.0.0.1:9000/${caminho}.json?ns=${projeto}-default-rtdb`, {
    method: body === undefined ? "GET" : "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer owner",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const agora = Date.now();
await db("", {
  categorias: {
    categoria: { id: "categoria", eventoId: "amostratec", ativa: true },
  },
  equipes: {
    equipe: {
      id: "equipe",
      eventoId: "amostratec",
      categoriaId: "categoria",
      predioId: "mecatronica",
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
        fimVotacao: agora + 3600000,
      },
    },
  },
});
const contas = [];
for (let inicio = 0; inicio < quantidade; inicio += 25)
  contas.push(
    ...(await Promise.all(
      Array.from(
        { length: Math.min(25, quantidade - inicio) },
        async (_, indice) => {
          const resposta = await fetch(
            "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                email: `carga-${agora}-${inicio + indice}@example.test`,
                password: "senha-teste-123",
                returnSecureToken: true,
              }),
            },
          );
          assert.ok(resposta.ok);
          const conta = await resposta.json();
          assert.ok(
            (
              await db(`usuarios/${conta.localId}`, {
                ativo: true,
                perfil: "publico",
              })
            ).ok,
          );
          return conta;
        },
      ),
    )),
  );
const inicio = performance.now();
const resultados = await Promise.all(
  contas.map(async (c) => {
    const tempo = performance.now();
    const r = await fetch(
      `http://127.0.0.1:5001/${projeto}/us-central1/registrarVoto`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${c.idToken}`,
        },
        body: JSON.stringify({
          data: { categoriaId: "categoria", equipeId: "equipe" },
        }),
      },
    );
    return { ok: r.ok, status: r.status, ms: performance.now() - tempo };
  }),
);
const votos = await (await db("votos/amostratec")).json();
const latencias = resultados.map((r) => r.ms).sort((a, b) => a - b);
console.log(
  JSON.stringify(
    {
      ambiente: "emuladores locais",
      usuariosDistintos: quantidade,
      sucessos: resultados.filter((r) => r.ok).length,
      votosPersistidos: Object.keys(votos || {}).length,
      duracaoMs: performance.now() - inicio,
      p95Ms: latencias[Math.ceil(quantidade * 0.95) - 1],
    },
    null,
    2,
  ),
);
assert.equal(resultados.filter((r) => r.ok).length, quantidade);
assert.equal(Object.keys(votos || {}).length, quantidade);
