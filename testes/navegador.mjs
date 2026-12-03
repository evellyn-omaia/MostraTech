import {
  chromium,
  expect,
} from "../frontend/node_modules/@playwright/test/index.mjs";
import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";

assert.ok(
  process.env.FIREBASE_EMULATOR_HUB,
  "Execute pelo emulators:exec em projeto demo.",
);
const projeto = "demo-amostratec-test";
const origem = "http://127.0.0.1:5179";
const senha = "senha-teste-123";
const auth = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1";
async function conta(nome) {
  const email = `${nome}-${Date.now()}@example.test`;
  const r = await fetch(`${auth}/accounts:signUp?key=fake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: senha, returnSecureToken: true }),
  });
  assert.equal(r.status, 200);
  const dados = await r.json();
  const atualizado = await fetch(
    `${auth}/projects/${projeto}/accounts:update`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer owner",
      },
      body: JSON.stringify({ localId: dados.localId, emailVerified: true }),
    },
  );
  assert.equal(atualizado.status, 200);
  return { ...dados, email };
}
async function db(caminho, body, method = "PUT") {
  const r = await fetch(
    `http://127.0.0.1:9000/${caminho}.json?ns=${projeto}-default-rtdb`,
    {
      method,
      headers: {
        Authorization: "Bearer owner",
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  );
  assert.equal(r.status, 200, await r.clone().text());
  return r.json();
}
await fetch(
  `http://127.0.0.1:9000/.settings/rules.json?ns=${projeto}-default-rtdb`,
  {
    method: "PUT",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: await readFile(
      new URL("../database.rules.json", import.meta.url),
      "utf8",
    ),
  },
);
const administrador = await conta("admin-visual"),
  publico = await conta("publico-visual");
await db("", {
  usuarios: Object.fromEntries(
    [
      [administrador, "administrador"],
      [publico, "publico"],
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
  categorias: {
    amostratec_mecanica_tarde: {
      id: "amostratec_mecanica_tarde",
      eventoId: "amostratec",
      cursoId: "mecanica",
      turnoId: "tarde",
      ativa: true,
      obrigatoria: false,
    },
  },
  configuracoes: {
    amostratec: {
      categoriasPorCursoTurno: { mecanica_tarde: "amostratec_mecanica_tarde" },
      associacoes: { mecatronica: { amostratec_mecanica_tarde: true } },
    },
  },
});
const vite = spawn(
  process.execPath,
  [
    "frontend/node_modules/vite/bin/vite.js",
    "frontend",
    "--host",
    "127.0.0.1",
    "--port",
    "5179",
    "--strictPort",
    "--bypass-lock",
  ],
  {
    cwd: process.cwd(),
    windowsHide: true,
    stdio: "ignore",
    env: {
      ...process.env,
      VITE_USE_EMULATORS: "true",
      VITE_FIREBASE_API_KEY: "fake",
      VITE_FIREBASE_PROJECT_ID: projeto,
      VITE_FIREBASE_AUTH_DOMAIN: `${projeto}.firebaseapp.com`,
      VITE_FIREBASE_DATABASE_URL: `https://${projeto}-default-rtdb.firebaseio.com`,
      VITE_PUBLIC_APP_URL: "https://mostratec-d6243.web.app",
    },
  },
);
let navegador, pagina;
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(origem)).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  navegador = await chromium.launch({ channel: "msedge", headless: true });
  await mkdir("test-results", { recursive: true });
  const erros = [],
    proibidas = [],
    socketsPublicos = [];
  const admin = await navegador.newContext({
    viewport: { width: 1280, height: 900 },
  });
  pagina = await admin.newPage();
  pagina.setDefaultTimeout(10000);
  const observar = (p) => {
    p.on("pageerror", (e) => erros.push(e.message));
    p.on("request", (r) => {
      if (/cloudfunctions\.net|firebasestorage\.googleapis\.com/.test(r.url()))
        proibidas.push(r.url());
    });
  };
  observar(pagina);
  async function login(p, c, rota = "/") {
    await p.goto(origem + rota);
    await p.getByLabel("E-mail", { exact: true }).fill(c.email);
    await p.getByLabel("Senha", { exact: true }).fill(senha);
    await p.getByRole("button", { name: "Entrar", exact: true }).click();
  }
  await login(pagina, administrador);
  await expect(
    pagina.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await expect(pagina.locator(".indicadores strong")).toHaveText([
    "0",
    "0",
    "0",
  ]);
  await pagina.screenshot({
    path: "test-results/dashboard-vazio.png",
    fullPage: true,
  });
  console.log("Dashboard vazio aprovado.");
  await pagina.getByRole("link", { name: "Cursos", exact: true }).click();
  await expect(pagina.locator(".codigo-predio img")).toHaveCount(2);
  const cursoNoite = pagina
    .locator(".curso-turno")
    .filter({ has: pagina.getByRole("heading", { name: /Noite/ }) });
  await cursoNoite
    .getByRole("checkbox", { name: "Automotiva", exact: true })
    .click();
  await expect(
    cursoNoite.getByRole("checkbox", { name: "Automotiva", exact: true }),
  ).toBeChecked();
  assert.equal(
    await db(
      "configuracoes/amostratec/categoriasPorCursoTurno/mecanica_noite",
      undefined,
      "GET",
    ),
    "amostratec_mecanica_noite",
  );
  await pagina.getByRole("link", { name: "Equipes", exact: true }).click();
  await pagina.getByRole("button", { name: "Adicionar equipe" }).click();
  await pagina
    .getByLabel("Nome do projeto", { exact: true })
    .fill("Projeto com fotografia");
  await pagina
    .getByLabel("Breve descrição")
    .fill("Descrição preservada e fotografia grande.");
  await pagina
    .getByRole("dialog")
    .locator("select")
    .nth(0)
    .selectOption("mecatronica");
  await pagina
    .getByRole("dialog")
    .locator("select")
    .nth(1)
    .selectOption("mecanica");
  await pagina
    .getByRole("dialog")
    .locator("select")
    .nth(2)
    .selectOption("tarde");
  const imagem = await pagina.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1600;
    c.height = 900;
    const ctx = c.getContext("2d"),
      g = ctx.createLinearGradient(0, 0, 1600, 900);
    g.addColorStop(0, "#104b72");
    g.addColorStop(1, "#f28d34");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1600, 900);
    return c.toDataURL("image/png").split(",")[1];
  });
  await pagina.locator('input[type="file"]').setInputFiles({
    name: "projeto.png",
    mimeType: "image/png",
    buffer: Buffer.from(imagem, "base64"),
  });
  await expect(pagina.getByAltText("Pré-visualização")).toBeVisible();
  await pagina.getByRole("button", { name: "Salvar equipe" }).click();
  await expect(pagina.getByText("Equipe salva com sucesso.")).toBeVisible();
  await expect(pagina.getByAltText("Projeto com fotografia")).toBeVisible();
  const equipes = await db("equipes", undefined, "GET"),
    id = Object.keys(equipes)[0];
  const foto = await db(`imagens/${id}`, undefined, "GET");
  assert.ok(foto.conteudo.length <= 273091);
  const dimensoes = await pagina
    .getByAltText("Projeto com fotografia")
    .evaluate((i) => ({ largura: i.naturalWidth, altura: i.naturalHeight }));
  assert.equal(dimensoes.largura, 1200);
  assert.equal(dimensoes.altura, 675);
  await pagina.getByRole("button", { name: "Editar", exact: true }).click();
  await pagina
    .getByLabel("Nome do projeto", { exact: true })
    .fill("Projeto atualizado");
  const imagemNova = await pagina.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1600;
    c.height = 900;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#11664d";
    ctx.fillRect(0, 0, 1600, 900);
    return c.toDataURL("image/png").split(",")[1];
  });
  await pagina
    .locator('input[type="file"]')
    .setInputFiles({
      name: "substituta.png",
      mimeType: "image/png",
      buffer: Buffer.from(imagemNova, "base64"),
    });
  await pagina.getByRole("button", { name: "Salvar equipe" }).click();
  await expect(
    pagina.getByRole("heading", { name: "Projeto atualizado", exact: true }),
  ).toBeVisible();
  await expect(pagina.getByAltText("Projeto atualizado")).not.toHaveAttribute(
    "src",
    foto.conteudo,
  );
  assert.notEqual(
    (await db(`imagens/${id}`, undefined, "GET")).conteudo,
    foto.conteudo,
  );
  for (const largura of [320, 360, 390, 1280]) {
    await pagina.setViewportSize({ width: largura, height: 900 });
    assert.ok(
      await pagina.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Overflow administrativo: ${largura}`,
    );
  }
  await db("equipes/temporaria", {
    ...equipes[id],
    id: "temporaria",
    nomeProjeto: "Projeto temporário",
  });
  const temporaria = pagina
    .locator(".equipe-admin")
    .filter({
      has: pagina.getByRole("heading", {
        name: "Projeto temporário",
        exact: true,
      }),
    });
  await temporaria
    .getByRole("button", { name: "Remover", exact: true })
    .click();
  await pagina.getByRole("button", { name: "Confirmar remoção" }).click();
  await expect(
    temporaria.getByText("Arquivada", { exact: true }),
  ).toBeVisible();
  await pagina.getByRole("link", { name: "Cursos", exact: true }).click();
  await pagina.getByText("Controle da votação", { exact: true }).click();
  const horario = (valor) =>
    new Date(valor - 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
  await pagina.locator('[name="inicio"]').fill(horario(Date.now() - 120000));
  await pagina.locator('[name="fim"]').fill(horario(Date.now() + 600000));
  await pagina.locator('[name="situacao"]').selectOption("aberto");
  await pagina.locator('[name="regras"]').check();
  await pagina
    .getByRole("button", { name: "Salvar controle da votação" })
    .click();
  await expect(pagina.getByText("Controle da votação salvo.")).toBeVisible();
  const visitantes = await navegador.newContext({
    viewport: { width: 390, height: 844 },
  });
  const eleitor = await visitantes.newPage();
  observar(eleitor);
  eleitor.on("websocket", (s) => {
    if (new URL(s.url()).port === "9000") socketsPublicos.push(s.url());
  });
  const transportesPublicos = [];
  eleitor.on("request", (r) => {
    const url = new URL(r.url());
    if (url.port === "9000" && !url.pathname.endsWith(".json"))
      transportesPublicos.push(url.pathname);
  });
  await login(eleitor, publico, "/?predio=mecatronica");
  await expect(
    eleitor.getByRole("heading", { name: "Selecione o turno e o curso" }),
  ).toBeVisible();
  await eleitor.getByRole("link", { name: /Mecânica/ }).click();
  await expect(eleitor.getByAltText("Projeto atualizado")).toBeVisible();
  await eleitor.getByRole("button", { name: "Votar", exact: true }).click();
  await eleitor.getByRole("button", { name: "Cancelar", exact: true }).click();
  await eleitor.getByRole("button", { name: "Votar", exact: true }).click();
  await eleitor.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(eleitor.getByText(/Voto registrado com sucesso/)).toBeVisible();
  await expect(
    eleitor.getByRole("button", { name: "Voto confirmado" }),
  ).toBeDisabled();
  await eleitor.reload();
  await expect(
    eleitor.getByRole("button", { name: "Voto confirmado" }),
  ).toBeDisabled();
  for (const largura of [320, 360, 375, 390, 430, 1280]) {
    await eleitor.setViewportSize({ width: largura, height: 844 });
    assert.ok(
      await eleitor.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Overflow votação: ${largura}`,
    );
  }
  await eleitor.setViewportSize({ width: 390, height: 844 });
  await eleitor.screenshot({
    path: "test-results/votacao-celular.png",
    fullPage: true,
  });
  assert.equal(
    socketsPublicos.length,
    0,
    "Visitante não deve abrir WebSocket do RTDB.",
  );
  assert.deepEqual(
    transportesPublicos,
    [],
    "Visitantes usam somente requisições JSON pontuais, sem long polling.",
  );
  await pagina.setViewportSize({ width: 1280, height: 900 });
  await pagina.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(pagina.locator(".indicadores strong")).toHaveText([
    "2",
    "1",
    "1",
  ]);
  const baixar = pagina.waitForEvent("download");
  await pagina.getByRole("button", { name: "Exportar resultados" }).click();
  const download = await baixar;
  assert.equal(download.suggestedFilename(), "amostratec-resultados.csv");
  await pagina.screenshot({
    path: "test-results/dashboard-desktop.png",
    fullPage: true,
  });
  const novo = await conta("novo-perfil-visual");
  const contextoNovo = await navegador.newContext();
  const novoVisitante = await contextoNovo.newPage(); observar(novoVisitante);
  await login(novoVisitante, novo, "/?predio=mecatronica");
  await expect(novoVisitante.getByRole("heading", { name: "Selecione o turno e o curso" })).toBeVisible();
  const perfilCriado = await db(`usuarios/${novo.localId}`, undefined, "GET");
  assert.equal(perfilCriado.perfil, "publico"); assert.equal(perfilCriado.email, novo.email);
  assert.deepEqual(proibidas, []);
  assert.deepEqual(erros, []);
  console.log(
    "Navegador Edge: login, dashboard vazio, 2 QR Codes, cadastro/foto 1200x675, edição, voto, recuperação, ranking, CSV e larguras 320–1280 px aprovados. Visitante: zero WebSockets e zero chamadas Functions/Storage.",
  );
} catch (erro) {
  await pagina
    ?.screenshot({ path: "test-results/falha.png", fullPage: true })
    .catch(() => {});
  console.error(
    await pagina
      ?.locator("body")
      .innerText()
      .catch(() => ""),
  );
  throw erro;
} finally {
  await navegador?.close();
  vite.kill();
}
