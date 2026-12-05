import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { prepararMigracao } from "../scripts/preparar-migracao.mjs";
const projeto = "demo-amostratec-test";
const base = "http://127.0.0.1:9000";
const auth = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1";
const timestamp = { ".sv": "timestamp" };
async function db(
  caminho,
  { method = "GET", body, token, operador = false } = {},
) {
  return fetch(
    `${base}/${caminho}.json?ns=${projeto}-default-rtdb${token ? "&auth=" + encodeURIComponent(token) : ""}`,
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
async function conta(nome, verificado = true) {
  const email = `${nome}-${Date.now()}@${nome === 'professor' ? 'docente.senai.br' : 'example.test'}`,
    password = "senha-teste-123";
  const r = await fetch(`${auth}/accounts:signUp?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.equal(r.status, 200);
  const usuario = await r.json();
  if (verificado) {
    const atualizar = await fetch(
      `${auth}/projects/${projeto}/accounts:update`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer owner",
        },
        body: JSON.stringify({ localId: usuario.localId, emailVerified: true }),
      },
    );
    assert.equal(atualizar.status, 200, await atualizar.text());
  }
  const login = await fetch(`${auth}/accounts:signInWithPassword?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.equal(login.status, 200);
  return { ...(await login.json()), email };
}
const recusa = async (r) =>
  assert.ok(
    [401, 403].includes(r.status),
    `Esperava recusa, recebeu ${r.status}: ${await r.text()}`,
  );
const sucesso = async (r) => assert.equal(r.status, 200, await r.text());
test(
  "Security Rules reais: REST + Authentication, votos gravados diretamente pelo cliente",
  { skip: !process.env.FIREBASE_EMULATOR_HUB, timeout: 120000 },
  async (t) => {
    assert.match(
      process.env.FIREBASE_DATABASE_EMULATOR_HOST,
      /^(127\.0\.0\.1|localhost):9000$/,
    );
    await sucesso(
      await fetch(`${base}/.settings/rules.json?ns=${projeto}-default-rtdb`, {
        method: "PUT",
        headers: {
          Authorization: "Bearer owner",
          "Content-Type": "application/json",
        },
        body: readFileSync(
          new URL("../database.rules.json", import.meta.url),
          "utf8",
        ),
      }),
    );
    const publico = await conta("publico"),
      professor = await conta("professor"),
      admin = await conta("admin"),
      novo = await conta("novo"),
      naoVerificado = await conta("nao-verificado", false);
    const equipe = {
      id: "equipe",
      eventoId: "amostratec",
      categoriaId: "categoria",
      predioId: "mecatronica",
      nomeProjeto: "Projeto",
      descricao: "Descrição",
      fotoUrl: "",
      ativa: true,
      criadoEm: 1,
      atualizadoEm: 1,
    };
    const categoria = {
      id: "categoria",
      eventoId: "amostratec",
      cursoId: "mecanica",
      turnoId: "tarde",
      ativa: true,
      obrigatoria: false,
    };
    const fixture = () => ({
      usuarios: Object.fromEntries(
        [
          [publico, "publico"],
          [professor, "professor"],
          [admin, "administrador"],
          [naoVerificado, "publico"],
        ].map(([c, perfil]) => [
          c.localId,
          {
            id: c.localId,
            nome: "Teste",
            email: c.email,
            perfil,
            ativo: true,
            criadoEm: 1,
          },
        ]),
      ),
      predios: {
        mecatronica: { id: "mecatronica", nome: "Mecatrônica", ativo: true },
        automotiva: { id: "automotiva", nome: "Automotiva", ativo: true },
      },
      cursos: { mecanica: { id: "mecanica", nome: "Mecânica", ativo: true } },
      turnos: {
        tarde: { id: "tarde", nome: "Tarde", ativo: true },
        noite: { id: "noite", nome: "Noite", ativo: true },
      },
      categorias: { categoria },
      equipes: { equipe, outra: { ...equipe, id: "outra" } },
      configuracoes: {
        amostratec: {
          categoriasPorCursoTurno: { mecanica_tarde: "categoria" },
          associacoes: {
            mecatronica: { categoria: true },
            automotiva: { categoria: true },
          },
          votacao: {
            situacao: "aberto",
            regrasConfirmadas: true,
            inicioVotacao: Date.now() - 60000,
            fimVotacao: Date.now() + 600000,
          },
        },
      },
    });
    const resetar = async () =>
      sucesso(await db("", { method: "PUT", body: fixture(), operador: true }));
    const alterar = async (caminho, body) =>
      sucesso(await db(caminho, { method: "PUT", body, operador: true }));
    const voto = (c = publico, extra = {}) => ({
      eventoId: "amostratec",
      usuarioId: c.localId,
      categoriaId: "categoria",
      equipeId: "equipe",
      cursoId: "mecanica",
      turnoId: "tarde",
      predioId: "mecatronica",
      perfilVotante: c === professor ? "professor" : "publico",
      registradoEm: timestamp,
      ...extra,
    });
    const enviar = (
      c = publico,
      extra = {},
      caminho = `votos/amostratec/${c.localId}/categoria`,
    ) => db(caminho, { method: "PUT", body: voto(c, extra), token: c.idToken });
    await t.test("Google simulado: GET autorizado, PUT fora do período recusado, voto persistido dentro do período", async () => {
      await resetar();
      const codificar = (valor) => Buffer.from(JSON.stringify(valor)).toString("base64url");
      const tokenGoogle = `${codificar({ alg: "none" })}.${codificar({ sub: "google-simulado", email: "google-simulado@example.test", email_verified: true, name: "Visitante de teste" })}.`;
      const resposta = await fetch(`${auth}/accounts:signInWithIdp?key=fake`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postBody: new URLSearchParams({ providerId: "google.com", id_token: tokenGoogle }).toString(), requestUri: "http://localhost", returnSecureToken: true }),
      });
      assert.equal(resposta.status, 200, await resposta.clone().text());
      const google = await resposta.json();
      const claims = JSON.parse(Buffer.from(google.idToken.split(".")[1], "base64url"));
      assert.equal(claims.firebase.sign_in_provider, "google.com");
      assert.equal(claims.email_verified, true);
      await sucesso(await db(`usuarios/${google.localId}`, { method: "PUT", token: google.idToken, body: {
        id: google.localId, nome: "Visitante de teste", email: "google-simulado@example.test", perfil: "publico", ativo: true, criadoEm: timestamp,
      } }));
      const caminho = `votos/amostratec/${google.localId}/categoria`;
      await sucesso(await db(caminho, { token: google.idToken }));
      await alterar("configuracoes/amostratec/votacao/fimVotacao", Date.now()-1000);
      await recusa(await enviar(google));
      assert.equal(await (await db(caminho, { token: google.idToken })).json(), null);
      await alterar("configuracoes/amostratec/votacao/fimVotacao", Date.now()+600000);
      await sucesso(await enviar(google));
      const persistido = await (await db(caminho, { token: google.idToken })).json();
      assert.equal(persistido.equipeId, "equipe");
      assert.equal(typeof persistido.registradoEm, "number");
      await recusa(await enviar(google));
      await recusa(await db(caminho, { method: "DELETE", token: google.idToken }));
      await recusa(await db(caminho, { token: "sessao-invalida" }));
    });
    await t.test(
      "voto válido, concorrência, imutabilidade e recuperação",
      async () => {
        await resetar();
        const respostas = await Promise.all(
          Array.from({ length: 12 }, () => enviar()),
        );
        assert.equal(respostas.filter((r) => r.status === 200).length, 1);
        assert.ok(
          respostas
            .filter((r) => r.status !== 200)
            .every((r) => [401, 403].includes(r.status)),
        );
        const caminho = `votos/amostratec/${publico.localId}/categoria`;
        const original = await (
          await db(caminho, { token: publico.idToken })
        ).json();
        assert.equal(original.equipeId, "equipe");
        assert.equal(typeof original.registradoEm, "number");
        await recusa(await enviar());
        await recusa(await enviar(publico, { equipeId: "outra" }));
        await recusa(
          await db(caminho, { method: "DELETE", token: publico.idToken }),
        );
        await recusa(
          await db(`votos/amostratec/${publico.localId}`, {
            method: "DELETE",
            token: publico.idToken,
          }),
        );
        assert.deepEqual(
          await (await db(caminho, { token: publico.idToken })).json(),
          original,
        );
        await sucesso(await enviar(professor));
        assert.equal(
          Object.keys(
            await (
              await db("votos/amostratec", { token: admin.idToken })
            ).json(),
          ).length,
          2,
        );
      },
    );
    await t.test(
      "identidade, perfil, horário, campos extras e caminhos adulterados",
      async () => {
        for (const extra of [
          { usuarioId: admin.localId },
          { registradoEm: 1 },
          { perfilVotante: "professor" },
          { cursoId: "outro" },
          { turnoId: "noite" },
          { predioId: "automotiva" },
          { categoriaId: "outra" },
          { extra: true },
          { eventoId: "outra" },
        ]) {
          await resetar();
          await recusa(await enviar(publico, extra));
        }
        await resetar();
        await recusa(
          await enviar(
            publico,
            {},
            `votos/amostratec/${admin.localId}/categoria`,
          ),
        );
        await recusa(await enviar(admin));
        await recusa(await enviar(naoVerificado));
        await recusa(
          await db("desconhecido", {
            method: "PUT",
            token: publico.idToken,
            body: true,
          }),
        );
        await recusa(
          await db(`votos/amostratec/${publico.localId}/categoria`, {
            method: "PUT",
            body: voto(),
          }),
        );
      },
    );
    await t.test(
      "validade de categoria, equipe, relações e janela de votação",
      async () => {
        for (const [caminho, valor] of [
          ["equipes/equipe", null],
          ["equipes/equipe/ativa", false],
          ["equipes/equipe/categoriaId", "outra"],
          ["categorias/categoria/ativa", false],
          ["categorias/categoria/eventoId", "outra"],
          ["configuracoes/amostratec/associacoes/mecatronica/categoria", false],
          [
            "configuracoes/amostratec/categoriasPorCursoTurno/mecanica_tarde",
            "outra",
          ],
          ["configuracoes/amostratec/votacao/situacao", "encerrado"],
          ["configuracoes/amostratec/votacao/regrasConfirmadas", false],
          [
            "configuracoes/amostratec/votacao/inicioVotacao",
            Date.now() + 3600000,
          ],
          ["configuracoes/amostratec/votacao/fimVotacao", 1],
          ["usuarios/" + publico.localId + "/ativo", false],
          ["predios/mecatronica/ativo", false],
          ["turnos/tarde/ativo", false],
        ]) {
          await resetar();
          await alterar(caminho, valor);
          await recusa(await enviar());
        }
      },
    );
    await t.test(
      "privacidade e bloqueio de escritas administrativas",
      async () => {
        await resetar();
        await sucesso(await enviar());
        for (const c of [publico, professor]) {
          for (const caminho of [
            "votos/amostratec",
            `votos/amostratec/${admin.localId}`,
            `usuarios/${admin.localId}`,
            "usuarios",
            "rankings",
            "resumos",
            "imagens",
          ])
            await recusa(await db(caminho, { token: c.idToken }));
          for (const [caminho, body] of [
            ["equipes/equipe/nomeProjeto", "Fraude"],
            ["configuracoes/amostratec/votacao/situacao", "aberto"],
            ["rankings/amostratec", 100],
            [
              "imagens/equipe",
              {
                conteudo: "data:image/webp;base64,AA==",
                atualizadoEm: timestamp,
              },
            ],
            [`usuarios/${c.localId}/perfil`, "administrador"],
          ])
            await recusa(
              await db(caminho, { method: "PUT", body, token: c.idToken }),
            );
        }
      },
    );
    await t.test("autocadastro somente público e imutável", async () => {
      await resetar();
      const perfil = {
        id: novo.localId,
        nome: "Visitante",
        email: novo.email,
        ativo: true,
        perfil: "publico",
        criadoEm: timestamp,
      };
      for (const extra of [
        { perfil: "administrador" },
        { perfil: "professor" },
        { extra: true },
        { email: "outra@example.test" },
        { id: "outro" },
        { criadoEm: 1 },
      ])
        await recusa(
          await db(`usuarios/${novo.localId}`, {
            method: "PUT",
            body: { ...perfil, ...extra },
            token: novo.idToken,
          }),
        );
      await sucesso(
        await db(`usuarios/${novo.localId}`, {
          method: "PUT",
          body: perfil,
          token: novo.idToken,
        }),
      );
      await recusa(
        await db(`usuarios/${novo.localId}/ativo`, {
          method: "PUT",
          body: false,
          token: novo.idToken,
        }),
      );
      await recusa(
        await db(`usuarios/${novo.localId}`, {
          method: "DELETE",
          token: novo.idToken,
        }),
      );
    });
    await t.test(
      "cadastro, edição, imagem, associação e configuração administrativos",
      async () => {
        await resetar();
        await alterar(
          "configuracoes/amostratec/votacao/situacao",
          "planejamento",
        );
        const nova = {
          ...equipe,
          id: "nova",
          criadoEm: timestamp,
          atualizadoEm: timestamp,
        };
        // Equipe nova sem o índice de projetos ativos é recusada; com ele, gravada atomicamente.
        await recusa(await db("equipes/nova", { method: "PUT", body: nova, token: admin.idToken }));
        await sucesso(await db("", { method: "PATCH", token: admin.idToken, body: {
          "equipes/nova": nova, "configuracoes/amostratec/projetosAtivos/categoria/mecatronica/nova": true } }));
        for (const extra of [
          { nomeProjeto: "" },
          { descricao: "" },
          { predioId: "inexistente" },
          { categoriaId: "inexistente" },
          { extra: true },
          { ativa: "sim" },
          { atualizadoEm: 1 },
        ])
          await recusa(
            await db("equipes/nova", {
              method: "PATCH",
              body: { ...extra, atualizadoEm: extra.atualizadoEm ?? timestamp },
              token: admin.idToken,
            }),
          );
        await sucesso(
          await db("equipes/nova", {
            method: "PATCH",
            body: { descricao: "Atualizada", atualizadoEm: timestamp },
            token: admin.idToken,
          }),
        );
        await sucesso(
          await db("imagens/nova", {
            method: "PUT",
            body: {
              conteudo: "data:image/webp;base64,AA==",
              atualizadoEm: timestamp,
            },
            token: admin.idToken,
          }),
        );
        await sucesso(await db("imagens/nova", { token: publico.idToken }));
        for (const conteudo of [
          "data:image/svg+xml;base64,AA==",
          "data:image/webp;base64," + "A".repeat(274000),
        ])
          await recusa(
            await db("imagens/nova", {
              method: "PUT",
              body: { conteudo, atualizadoEm: timestamp },
              token: admin.idToken,
            }),
          );
        await recusa(
          await db("equipes/nova", { method: "DELETE", token: admin.idToken }),
        );
        await recusa(
          await db("equipes/nova", {
            method: "PATCH",
            body: { ativa: false, atualizadoEm: timestamp },
            token: admin.idToken,
          }),
        );
        const id = "amostratec_mecanica_noite";
        await sucesso(
          await db(`categorias/${id}`, {
            method: "PUT",
            body: { ...categoria, id, turnoId: "noite" },
            token: admin.idToken,
          }),
        );
        await recusa(
          await db("categorias/duplicada", {
            method: "PUT",
            body: { ...categoria, id: "duplicada" },
            token: admin.idToken,
          }),
        );
        await sucesso(
          await db(
            "configuracoes/amostratec/categoriasPorCursoTurno/mecanica_noite",
            { method: "PUT", body: id, token: admin.idToken },
          ),
        );
        await sucesso(
          await db(`configuracoes/amostratec/associacoes/automotiva/${id}`, {
            method: "PUT",
            body: true,
            token: admin.idToken,
          }),
        );
        // Sem Functions, o administrador agenda diretamente; as regras verificam horários e projetos.
        await recusa(await db("configuracoes/amostratec/votacao", { method: "PUT", token: admin.idToken,
          body: { situacao: "aberto", regrasConfirmadas: true, inicioVotacao: Date.now() - 60000, fimVotacao: Date.now() - 1000 } }));
        await recusa(await db("configuracoes/amostratec/votacao", { method: "PUT", token: publico.idToken,
          body: { situacao: "aberto", regrasConfirmadas: true, inicioVotacao: Date.now() - 60000, fimVotacao: Date.now() + 600000 } }));
        await sucesso(
          await db("configuracoes/amostratec/votacao", {
            method: "PUT",
            body: {
              situacao: "aberto",
              regrasConfirmadas: true,
              inicioVotacao: Date.now() - 60000,
              fimVotacao: Date.now() + 600000,
            },
            token: admin.idToken,
          }),
        );
        await recusa(
          await db("configuracoes/amostratec/votacao", {
            method: "DELETE",
            token: admin.idToken,
          }),
        );
      },
    );
    await t.test(
      "migração aditiva sobre cópia legada preserva votos no emulador",
      async () => {
        const legado = structuredClone(fixture());
        legado.eventos = {
          legado: { situacao: "pausado", inicioVotacao: 1, fimVotacao: 2 },
        };
        legado.categorias.categoria.eventoId = "legado";
        for (const equipe of Object.values(legado.equipes))
          equipe.eventoId = "legado";
        legado.configuracoes = {
          legado: { associacoes: { mecatronica: { categoria: true } } },
        };
        const original = { ...voto(), eventoId: "legado", registradoEm: 123 };
        legado.votos = {
          legado: { [publico.localId]: { categoria: original } },
        };
        await sucesso(
          await db("", { method: "PUT", body: legado, operador: true }),
        );
        const patch = prepararMigracao(legado);
        await sucesso(
          await db("", { method: "PATCH", body: patch, operador: true }),
        );
        assert.deepEqual(
          await (
            await db(`votos/legado/${publico.localId}/categoria`, {
              token: publico.idToken,
            })
          ).json(),
          original,
        );
        await alterar("configuracoes/legado/votacao", {
          situacao: "aberto",
          regrasConfirmadas: true,
          inicioVotacao: Date.now() - 60000,
          fimVotacao: Date.now() + 600000,
        });
        await sucesso(
          await enviar(
            professor,
            { eventoId: "legado" },
            `votos/legado/${professor.localId}/categoria`,
          ),
        );
        await recusa(
          await enviar(
            publico,
            { eventoId: "legado" },
            `votos/legado/${publico.localId}/categoria`,
          ),
        );
      },
    );
    await t.test(
      "primeiro voto congela estrutura mesmo depois de pausar",
      async () => {
        await resetar();
        await sucesso(await enviar());
        await alterar("configuracoes/amostratec/votacao/situacao", "pausado");
        for (const extra of [
          { predioId: "automotiva" },
          { categoriaId: "outra" },
          { eventoId: "outro" },
        ])
          await recusa(
            await db("equipes/equipe", {
              method: "PATCH",
              body: { ...extra, atualizadoEm: timestamp },
              token: admin.idToken,
            }),
          );
        // Associações deixaram de ser congeladas: desativar após votos preserva os votos registrados.
        const votosCongelados = await (await db("votos/amostratec")).json();
        await sucesso(
          await db(
            "configuracoes/amostratec/associacoes/mecatronica/categoria",
            { method: "PUT", body: false, token: admin.idToken },
          ),
        );
        assert.deepEqual(await (await db("votos/amostratec")).json(), votosCongelados);
        assert.ok(Object.keys(votosCongelados || {}).length > 0);
        await recusa(
          await db(
            "configuracoes/amostratec/categoriasPorCursoTurno/mecanica_tarde",
            { method: "DELETE", token: admin.idToken },
          ),
        );
        await sucesso(
          await db("equipes/equipe", {
            method: "PATCH",
            body: { nomeProjeto: "Nome atualizado", atualizadoEm: timestamp },
            token: admin.idToken,
          }),
        );
        await recusa(
          await db("equipes/equipe", {
            method: "DELETE",
            token: admin.idToken,
          }),
        );
        // Arquivamento durante a pausa preserva os votos já registrados.
        const votosAntes = await (await db("votos", { operador: true })).json();
        await sucesso(await db("equipes/equipe", { method: "PATCH", body: { ativa: false, atualizadoEm: timestamp }, token: admin.idToken }));
        assert.deepEqual(await (await db("votos", { operador: true })).json(), votosAntes);
      },
    );
    await t.test("nova equipe durante votação aberta preserva votos e estrutura existentes", async () => {
      await resetar();
      await sucesso(await enviar());
      const votosAntes = await (await db("votos", { operador: true })).json();
      const nova = { ...equipe, id: "nova-aberta", criadoEm: timestamp, atualizadoEm: timestamp };
      const criarNova = (token) => db("", { method: "PATCH", token, body: {
        "equipes/nova-aberta": nova, "configuracoes/amostratec/projetosAtivos/categoria/mecatronica/nova-aberta": true } });
      for (const token of [publico.idToken, professor.idToken]) await recusa(await criarNova(token));
      await sucesso(await criarNova(admin.idToken));
      await recusa(await db("equipes/nova-aberta", { method: "PATCH", body: { ativa: false, atualizadoEm: timestamp }, token: admin.idToken }));
      await recusa(await db("equipes/nova-aberta", { method: "DELETE", token: admin.idToken }));
      await recusa(await db("equipes/invalida", { method: "PUT", body: { ...nova, id: "invalida", categoriaId: "inexistente" }, token: admin.idToken }));
      await recusa(await enviar(publico, { equipeId: "nova-aberta" }));
      await sucesso(await enviar(professor, { equipeId: "nova-aberta" }));
      const votosDepois = await (await db("votos", { operador: true })).json();
      assert.deepEqual(votosDepois.amostratec[publico.localId], votosAntes.amostratec[publico.localId]);
      assert.equal(votosDepois.amostratec[professor.localId].categoria.equipeId, "nova-aberta");
    });
    await t.test("administrador não pode apagar votos mesmo com votação pausada", async () => {
      await resetar();
      await sucesso(await enviar());
      await alterar("configuracoes/amostratec/votacao/situacao", "pausado");
      for (const caminho of ["votos", "votos/amostratec", `votos/amostratec/${publico.localId}/categoria`, "rankings", "resumos", "agregacoes"]) {
        await recusa(await db(caminho, { method: "DELETE", token: admin.idToken }));
      }
      await recusa(await db("", { method: "PATCH", token: admin.idToken, body: { votos: null, rankings: null, resumos: null, agregacoes: null } }));
      assert.ok(await (await db("votos/amostratec", { operador: true })).json());
    });
  },
);
