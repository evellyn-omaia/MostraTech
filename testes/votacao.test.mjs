import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
const raiz = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../functions/lib",
);
function ambiente({ legado = false } = {}) {
  const agora = Date.now();
  const edicaoId = legado ? "legado" : "amostratec";
  const dados = {
    usuarios: {
      visitante: { ativo: true, perfil: "publico" },
      admin: { ativo: true, perfil: "administrador" },
    },
    predios: { mecatronica: { ativo: true }, automotiva: { ativo: true } },
    cursos: { mecanica: { ativo: true } },
    turnos: { tarde: { ativo: true }, noite: { ativo: true } },
    categorias: {
      categoria: {
        id: "categoria",
        ativa: true,
        eventoId: edicaoId,
        cursoId: "mecanica",
        turnoId: "tarde",
      },
    },
    equipes: {
      equipe: {
        id: "equipe",
        ativa: true,
        eventoId: edicaoId,
        categoriaId: "categoria",
        predioId: "mecatronica",
        nomeProjeto: "Projeto",
        descricao: "Descrição",
        fotoUrl: "",
      },
    },
    configuracoes: {
      [edicaoId]: {
        votacao: {
          situacao: "aberto",
          inicioVotacao: agora - 10000,
          fimVotacao: agora + 60000,
          regrasConfirmadas: true,
        },
        associacoes: { mecatronica: { categoria: true } },
      },
    },
  };
  if (legado)
    dados.eventos = {
      legado: {
        situacao: "aberto",
        inicioVotacao: agora - 10000,
        fimVotacao: agora + 60000,
      },
    };
  const ler = (caminho) =>
    caminho
      ? (caminho
          .split("/")
          .filter(Boolean)
          .reduce((valor, k) => valor?.[k], dados) ?? null)
      : dados;
  const gravar = (caminho, valor) => {
    const partes = caminho.split("/").filter(Boolean);
    let alvo = dados;
    for (const parte of partes.slice(0, -1)) alvo = alvo[parte] ||= {};
    if (valor === null) delete alvo[partes.at(-1)];
    else alvo[partes.at(-1)] = structuredClone(valor);
  };
  let sequencia = 0;
  const banco = {
    ref(caminho = "") {
      return {
        get: async () => ({ val: () => structuredClone(ler(caminho)) }),
        set: async (v) => gravar(caminho, v),
        update: async (valores) => {
          for (const [k, v] of Object.entries(valores))
            gravar(caminho ? [caminho, k].join("/") : k, v);
        },
        push: async (valor) => {
          const id = "registro" + ++sequencia;
          gravar(caminho + "/" + id, valor);
          return { key: id };
        },
        transaction: async (atualizar) => {
          const novo = atualizar(structuredClone(ler(caminho)));
          if (novo !== undefined) gravar(caminho, novo);
          return {
            committed: novo !== undefined,
            snapshot: {
              val: () => structuredClone(ler(caminho)),
              exists: () => ler(caminho) !== null,
            },
          };
        },
      };
    },
  };
  class HttpsError extends Error {
    constructor(code, mensagem) {
      super(mensagem);
      this.code = code;
    }
  }
  const cache = new Map();
  function carregar(arquivo) {
    if (cache.has(arquivo)) return cache.get(arquivo);
    const exports = {};
    cache.set(arquivo, exports);
    vm.runInNewContext(
      readFileSync(arquivo, "utf8"),
      {
        exports,
        require: (nome) =>
          nome.startsWith(".")
            ? carregar(resolve(dirname(arquivo), nome + ".js"))
            : nome === "firebase-admin/app"
              ? { initializeApp() {} }
              : nome === "firebase-admin/database"
                ? { getDatabase: () => banco }
                : nome === "firebase-admin/auth"
                  ? {
                      getAuth: () => ({
                        getUser: async () => ({ customClaims: {} }),
                        setCustomUserClaims: async () => {},
                      }),
                    }
                  : nome === "firebase-functions/v2/https"
                    ? {
                        HttpsError,
                        onCall: (opcoes, funcao) => funcao || opcoes,
                      }
                    : { onValueCreated: (_p, f) => f },
      },
      { filename: arquivo },
    );
    return exports;
  }
  const api = carregar(resolve(raiz, "index.js"));
  const votar = (uid = "visitante", extra = {}) =>
    api.registrarVoto({
      auth: uid ? { uid } : null,
      data: { categoriaId: "categoria", equipeId: "equipe", ...extra },
    });
  const administrar = (data) =>
    api.administrar({ auth: { uid: "admin" }, data });
  return { dados, api, votar, administrar, ler, gravar, edicaoId };
}
test("funciona sem nó eventos e reaproveita edição legada sem migração", async () => {
  for (const legado of [false, true]) {
    const a = ambiente({ legado });
    await a.votar();
    assert.equal(
      a.ler(`votos/${a.edicaoId}/visitante/categoria`).equipeId,
      "equipe",
    );
  }
});
test("reenvio idempotente mantém voto imutável", async () => {
  const a = ambiente();
  await a.votar();
  await a.votar();
  await assert.rejects(a.votar("visitante", { equipeId: "outra" }), {
    code: "already-exists",
  });
  assert.equal(
    a.ler("votos/amostratec/visitante/categoria").equipeId,
    "equipe",
  );
});
test("ignora UID informado pelo cliente", async () => {
  const a = ambiente();
  await a.votar("visitante", { usuarioId: "admin" });
  assert.equal(a.ler("votos/amostratec/admin"), null);
});
test("edição enviada pelo cliente não altera namespace", async () => {
  const a = ambiente();
  await assert.rejects(a.votar("visitante", { eventoId: "outra" }), {
    code: "invalid-argument",
  });
});
test("bloqueia usuário sem autenticação, inativo e administrador", async () => {
  const a = ambiente();
  await assert.rejects(a.votar(""), { code: "unauthenticated" });
  a.dados.usuarios.visitante.ativo = false;
  await assert.rejects(a.votar(), { code: "permission-denied" });
  await assert.rejects(a.votar("admin"), { code: "permission-denied" });
});
test("professor vota como votante, sem privilégios administrativos", async () => {
  const a = ambiente();
  a.dados.usuarios.visitante.perfil = "professor";
  await a.votar();
  assert.equal(
    a.ler("votos/amostratec/visitante/categoria").perfilVotante,
    "professor",
  );
  await assert.rejects(
    a.api.administrar({
      auth: { uid: "visitante" },
      data: { operacao: "removerEquipe", id: "equipe" },
    }),
    { code: "permission-denied" },
  );
});
test("valida horário do servidor, abertura e regras confirmadas", async () => {
  for (const alteracao of [
    { situacao: "encerrado" },
    { regrasConfirmadas: false },
    { inicioVotacao: Date.now() + 60000 },
    { fimVotacao: Date.now() - 1 },
  ]) {
    const a = ambiente();
    Object.assign(a.dados.configuracoes.amostratec.votacao, alteracao);
    await assert.rejects(a.votar(), { code: "failed-precondition" });
  }
});
test("recusa categoria incompatível, equipe inativa e associação ausente", async () => {
  for (const mudar of [
    (a) => (a.dados.equipes.equipe.ativa = false),
    (a) => (a.dados.equipes.equipe.categoriaId = "outra"),
    (a) => (a.dados.configuracoes.amostratec.associacoes = {}),
  ]) {
    const a = ambiente();
    mudar(a);
    await assert.rejects(a.votar(), { code: "failed-precondition" });
  }
});
test("não aceita caminhos maliciosos nem payload ausente", async () => {
  const a = ambiente();
  await assert.rejects(a.votar("visitante", { categoriaId: "../outro" }), {
    code: "invalid-argument",
  });
  await assert.rejects(
    a.api.registrarVoto({ auth: { uid: "visitante" }, data: null }),
    { code: "invalid-argument" },
  );
});
for (const quantidade of [100, 500, 1000])
  test(`${quantidade} usuários distintos: contagem e idempotência em banco simulado, sem evidência de carga real`, async () => {
    const a = ambiente();
    for (let i = 0; i < quantidade; i++)
      a.dados.usuarios["uid" + i] = {
        ativo: true,
        perfil: i % 2 ? "professor" : "publico",
      };
    await Promise.all(
      Array.from({ length: quantidade }, (_, i) => a.votar("uid" + i)),
    );
    await Promise.all(
      Array.from({ length: quantidade }, (_, i) => {
        const uid = "uid" + i;
        const evento = {
          params: { eventoId: "amostratec", uid, categoriaId: "categoria" },
          data: { val: () => a.ler(`votos/amostratec/${uid}/categoria`) },
        };
        return a.api.agregarVoto(evento);
      }),
    );
    const resumos = Object.values(a.ler("resumos/amostratec"));
    assert.equal(
      resumos.reduce((s, r) => s + r.pessoas, 0),
      quantidade,
    );
    assert.equal(
      resumos.reduce((s, r) => s + r.votos, 0),
      quantidade,
    );
    assert.ok(resumos.every((r) => r.processados === undefined));
  });
test("pessoas são únicas mesmo votando em categorias diferentes e projeção não expõe UIDs", async () => {
  const a = ambiente();
  await a.votar();
  const evento = {
    params: {
      eventoId: "amostratec",
      uid: "visitante",
      categoriaId: "categoria",
    },
    data: { val: () => a.ler("votos/amostratec/visitante/categoria") },
  };
  await a.api.agregarVoto(evento);
  await a.api.agregarVoto(evento);
  await a.api.agregarVoto({
    ...evento,
    params: { ...evento.params, categoriaId: "segunda" },
  });
  const resumos = Object.values(a.ler("resumos/amostratec"));
  assert.equal(
    resumos.reduce((s, r) => s + r.pessoas, 0),
    1,
  );
  assert.equal(
    resumos.reduce((s, r) => s + r.votos, 0),
    2,
  );
  assert.ok(!JSON.stringify(resumos).includes("visitante"));
});
test("reconciliação adiciona votos legados uma única vez", async () => {
  const a = ambiente({ legado: true });
  await a.votar();
  await a.api.reconciliarRanking({ auth: { uid: "admin" }, data: {} });
  await a.api.reconciliarRanking({ auth: { uid: "admin" }, data: {} });
  assert.equal(
    Object.values(a.ler("resumos/legado")).reduce((s, r) => s + r.votos, 0),
    1,
  );
});
test("admin configura associações sem evento e reutiliza categoria existente", async () => {
  const a = ambiente();
  a.dados.configuracoes.amostratec.votacao.situacao = "pausado";
  await a.administrar({
    operacao: "associarCurso",
    predioId: "automotiva",
    cursoId: "mecanica",
    turnoId: "tarde",
    associado: true,
  });
  assert.equal(Object.keys(a.dados.categorias).length, 1);
  assert.equal(
    a.ler("configuracoes/amostratec/associacoes/automotiva/categoria"),
    true,
  );
});
test("remoção exclui equipe sem votos e arquiva equipe com votos", async () => {
  for (const comVotos of [false, true]) {
    const a = ambiente();
    if (comVotos) await a.votar();
    a.dados.configuracoes.amostratec.votacao.situacao = "pausado";
    await a.administrar({ operacao: "removerEquipe", id: "equipe" });
    assert.equal(
      comVotos ? a.ler("equipes/equipe").ativa : a.ler("equipes/equipe"),
      comVotos ? false : null,
    );
    if (comVotos) assert.ok(a.ler("votos/amostratec/visitante/categoria"));
  }
});
test("não muda curso/turno/prédio de equipe com voto nem remove durante votação aberta", async () => {
  const a = ambiente();
  await a.votar();
  await assert.rejects(
    a.administrar({ operacao: "removerEquipe", id: "equipe" }),
    { code: "failed-precondition" },
  );
  a.dados.configuracoes.amostratec.votacao.situacao = "pausado";
  a.dados.configuracoes.amostratec.associacoes.automotiva = { categoria: true };
  await assert.rejects(
    a.administrar({
      operacao: "salvarEquipe",
      id: "equipe",
      registro: { ...a.dados.equipes.equipe, predioId: "automotiva" },
    }),
    { code: "failed-precondition" },
  );
});
test("requisições simultâneas da mesma conta não criam votos duplicados", async () => {
  const a = ambiente();
  await Promise.all(Array.from({ length: 50 }, () => a.votar()));
  assert.equal(Object.keys(a.ler("votos/amostratec/visitante")).length, 1);
});
