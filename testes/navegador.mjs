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
  cursos: {
    automotiva: { id: "automotiva", nome: "Automotiva", ativo: true },
    mecanica: { id: "mecanica", nome: "Mecânica", ativo: true },
    mecatronica: { id: "mecatronica", nome: "Mecatrônica", ativo: true },
  },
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
const modo = process.env.MODO_NAVEGADOR || "dev";
const env = {
  ...process.env,
  VITE_USE_EMULATORS: "true",
  VITE_FIREBASE_API_KEY: "fake",
  VITE_FIREBASE_PROJECT_ID: projeto,
  VITE_FIREBASE_AUTH_DOMAIN: `${projeto}.firebaseapp.com`,
  VITE_FIREBASE_DATABASE_URL: `https://${projeto}-default-rtdb.firebaseio.com`,
  VITE_PUBLIC_APP_URL: "https://mostratec-d6243.web.app",
};
const dist = new URL(
  "../test-results/navegador-dist",
  import.meta.url,
).pathname.replace(/^\/(?:([A-Z]:))/i, "$1");
if (modo === "producao") {
  const build = spawn(
    process.execPath,
    [
      "frontend/node_modules/vite/bin/vite.js",
      "build",
      "frontend",
      "--mode",
      "benchmark",
      "--outDir",
      dist,
      "--emptyOutDir",
    ],
    { env, windowsHide: true, stdio: "inherit" },
  );
  assert.equal(await new Promise((resolve) => build.on("exit", resolve)), 0);
}
const args =
  modo === "producao"
    ? [
        "frontend/node_modules/vite/bin/vite.js",
        "preview",
        "frontend",
        "--outDir",
        dist,
      ]
    : ["frontend/node_modules/vite/bin/vite.js", "frontend", "--bypass-lock"];
const vite = spawn(
  process.execPath,
  [...args, "--host", "127.0.0.1", "--port", "5179", "--strictPort"],
  { cwd: process.cwd(), windowsHide: true, stdio: "ignore", env },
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
  const resolucoes = [[320,568],[360,640],[390,844],[430,932],[768,1024],[1024,768],[1280,720],[1366,768],[1920,1080]];
  async function proporcoes(p, nome) {
    const anterior = p.viewportSize();
    await mkdir("test-results/proporcoes", { recursive: true });
    for (const [width, height] of resolucoes) {
      await p.setViewportSize({ width, height });
      const medidas = await p.evaluate(() => {
        const dialogo = document.querySelector("dialog[open]");
        const r = dialogo?.getBoundingClientRect();
        const progresso = document.querySelector(".progresso-votacao")?.getBoundingClientRect();
        const projetos = document.querySelector(".projetos")?.getBoundingClientRect();
        return { largura: document.documentElement.scrollWidth, altura: document.documentElement.scrollHeight,
          modal: r && { x:r.x, y:r.y, right:r.right, bottom:r.bottom, width:r.width },
          progresso: progresso?.height, projetos: projetos?.top };
      });
      assert.ok(medidas.largura <= width, `${nome}: overflow horizontal em ${width}x${height}`);
      if (nome === "login" && width >= 768) assert.ok(medidas.altura <= height, `Login exige rolagem em ${width}x${height}: ${medidas.altura}`);
      if (nome === "login") {
        const cartao = await p.locator(".pagina-login").boundingBox();
        assert.ok(Math.abs(cartao.x + cartao.width / 2 - width / 2) < 2, "Login deve estar centralizado horizontalmente.");
        if (width >= 768) assert.ok(Math.abs(cartao.y + cartao.height / 2 - height / 2) < 2, "Login deve estar centralizado verticalmente.");
      }
      if (medidas.modal) {
        const r = medidas.modal;
        assert.ok(r.x >= 0 && r.y >= 0 && r.right <= width + 1 && r.bottom <= height + 1, `${nome}: modal fora da tela ${width}x${height}`);
        const fechar = p.getByRole("button", { name: "Fechar", exact: true });
        await expect(fechar).toBeInViewport();
        const dialogo = p.getByRole("dialog").last();
        await dialogo.evaluate(d => { d.scrollTop = d.scrollHeight; });
        await expect(fechar).toBeInViewport();
        await dialogo.evaluate(d => { d.scrollTop = 0; });
      }
      if (medidas.progresso) assert.ok(medidas.progresso <= 110, `Progresso excessivo: ${medidas.progresso}`);
      if (["dashboard", "equipes-admin", "organizacao"].includes(nome) && width < 900) {
        await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const livre = await p.evaluate(() => {
          const ultimo = document.querySelector(".pagina-admin > :last-child")?.getBoundingClientRect();
          const nav = document.querySelector(".navegacao-admin")?.getBoundingClientRect();
          return !ultimo || !nav || ultimo.bottom <= nav.top + 1;
        });
        assert.ok(livre, `${nome}: conteúdo final encoberto pela navegação`);
        await p.evaluate(() => window.scrollTo(0, 0));
      }
      if (nome === "projetos" && width >= 1024) assert.ok(medidas.projetos < 420, `Projetos começam muito abaixo: ${medidas.projetos}`);
      if (width === 390 || width === 1366) await p.screenshot({ path: `test-results/proporcoes/${nome}-${width === 390 ? "mobile" : "desktop"}.png`, fullPage: true, animations: "disabled" });
    }
    await p.setViewportSize(anterior);
    console.log(`Proporções aprovadas: ${nome}, 9 resoluções.`);
  }
  async function login(p, c, rota = "/") {
    await p.goto(origem + rota);
    if (c === administrador) {
      await proporcoes(p, "login");
      await p.screenshot({ path: "test-results/login-desktop.png", fullPage: true, animations: "disabled" });
      await p.setViewportSize({ width: 390, height: 844 });
      await p.screenshot({ path: "test-results/login-mobile.png", fullPage: true, animations: "disabled" });
      await p.setViewportSize({ width: 1280, height: 900 });
    }
    await p.getByLabel("E-mail", { exact: true }).fill(c.email);
    await p.getByLabel("Senha", { exact: true }).fill(senha);
    await p.getByRole("button", { name: "Entrar", exact: true }).click();
    if (c !== administrador) {
      await expect(p.getByRole("heading", { name: "Como funciona a votação?" })).toBeVisible();
      await proporcoes(p, "instrucoes");
      await p.screenshot({ path: "test-results/instrucoes.png", fullPage: true, animations: "disabled" });
      await p.getByRole("button", { name: /(?:Começar|Continuar) votação/ }).click();
    }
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
    fullPage: true, animations: "disabled",
  });
  await proporcoes(pagina, "dashboard");
  console.log("Dashboard vazio aprovado.");
  await pagina.getByRole("link", { name: "Organização", exact: true }).click();
  await expect(pagina.locator(".codigo-predio img")).toHaveCount(0);
  await expect(pagina.locator(".organizacao-predios .skeleton")).toHaveCount(0);
  await pagina.screenshot({
    path: "test-results/organizacao-desktop.png",
    fullPage: true, animations: "disabled",
  });
  await proporcoes(pagina, "organizacao");
  for (const largura of [320, 390, 1440]) {
    await pagina.setViewportSize({ width: largura, height: 900 });
    assert.ok(
      await pagina.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Overflow Organização: ${largura}`,
    );
  }
  await pagina.setViewportSize({ width: 390, height: 844 });
  await pagina.screenshot({
    path: "test-results/organizacao-mobile.png",
    fullPage: true, animations: "disabled",
  });
  await pagina.setViewportSize({ width: 1280, height: 900 });
  await pagina
    .getByRole("button", { name: "QR Codes dos prédios", exact: true })
    .click();
  await expect(pagina.locator(".codigo-predio img")).toHaveCount(2);
  await proporcoes(pagina, "qr-codes");
  await pagina.screenshot({ path: "test-results/qr-codes.png", fullPage: true, animations: "disabled" });
  await pagina.getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(pagina.getByRole("dialog")).toHaveCount(0);
  const cursoNoite = pagina.getByRole("checkbox", {
    name: "Automotiva · Mecânica · Noite",
    exact: true,
  });
  await cursoNoite.click();
  await expect(cursoNoite).toBeChecked();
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
  await proporcoes(pagina, "cadastro-equipe");
  await pagina.screenshot({ path: "test-results/cadastro-equipe.png", fullPage: true, animations: "disabled" });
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
  await proporcoes(pagina, "equipes-admin");
  await pagina.screenshot({ path: "test-results/equipes-desktop.png", fullPage: true, animations: "disabled" });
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
  await pagina.locator('input[type="file"]').setInputFiles({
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
  const temporaria = pagina.locator(".equipe-admin").filter({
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
  await pagina.getByRole("link", { name: "Dashboard", exact: true }).click();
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
  await proporcoes(eleitor, "turno-curso");
  await eleitor.screenshot({ path: "test-results/turno-curso.png", fullPage: true, animations: "disabled" });
  await eleitor.getByRole("link", { name: "Voltar", exact: true }).click();
  await proporcoes(eleitor, "predios");
  const antesVoltar = eleitor.url();
  await eleitor.getByRole("link", { name: "Voltar", exact: true }).click();
  await expect(eleitor.getByRole("heading", { name: "Como funciona a votação?" })).toBeVisible();
  await eleitor.getByRole("button", { name: /Começar votação/ }).click();
  await expect(eleitor.getByRole("heading", { name: "Selecione o turno e o curso" })).toBeVisible();
  await eleitor.getByRole("link", { name: "Voltar", exact: true }).click();
  assert.equal(eleitor.url(), antesVoltar);
  await eleitor.screenshot({ path: "test-results/predios.png", fullPage: true, animations: "disabled" });
  await eleitor.getByRole("link", { name: /Mecatrônica/ }).click();
  await eleitor.getByRole("link", { name: /Mecânica/ }).click();
  await expect(eleitor.getByAltText("Projeto atualizado")).toBeVisible();
  const ampliarFoto = eleitor.getByRole("button", { name: "Ampliar fotografia de Projeto atualizado", exact: true });
  await ampliarFoto.click();
  await expect(eleitor.getByRole("dialog", { name: "Projeto atualizado", exact: true })).toBeVisible();
  await proporcoes(eleitor, "detalhes");
  await eleitor.screenshot({ path: "test-results/detalhes-mobile.png", fullPage: true, animations: "disabled" });
  assert.equal(await eleitor.evaluate(() => document.body.style.overflow), "hidden");
  await eleitor.keyboard.press("Escape");
  await expect(eleitor.getByRole("dialog")).toHaveCount(0);
  await expect(ampliarFoto).toBeFocused();
  const alturaFoto = await eleitor.getByAltText("Projeto atualizado", { exact: true }).evaluate(async (img) => {
    await img.decode();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return img.getBoundingClientRect().height;
  });
  assert.ok(alturaFoto > 0, "A fotografia deve continuar visível depois de fechar a ampliação.");
  await proporcoes(eleitor, "projetos");
  await eleitor.screenshot({ path: "test-results/projetos-mobile.png", fullPage: true, animations: "disabled" });
  await eleitor.setViewportSize({ width: 1280, height: 900 });
  await eleitor.screenshot({ path: "test-results/projetos-desktop.png", fullPage: true, animations: "disabled" });
  await eleitor.setViewportSize({ width: 390, height: 844 });
  await eleitor.getByRole("button", { name: /Ver detalhes do projeto/ }).click();
  await eleitor.mouse.click(2, 2);
  await expect(eleitor.getByRole("dialog")).toHaveCount(0);
  await eleitor.getByRole("button", { name: /Ver detalhes do projeto/ }).click();
  await eleitor.getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(eleitor.getByRole("dialog")).toHaveCount(0);
  await eleitor.getByRole("button", { name: /Ver detalhes do projeto/ }).click();
  await eleitor.getByRole("dialog").getByRole("button", { name: "Votar neste projeto", exact: true }).click();
  await proporcoes(eleitor, "confirmacao-voto");
  await eleitor.screenshot({ path: "test-results/confirmacao-voto.png", fullPage: true, animations: "disabled" });
  await eleitor.getByRole("button", { name: "Cancelar", exact: true }).click();
  await eleitor.getByRole("button", { name: "Votar neste projeto", exact: true }).click();
  await eleitor.getByRole("button", { name: "Confirmar voto", exact: true }).click();
  await expect(eleitor.getByText(/Voto registrado com sucesso/)).toBeVisible();
  const persistido = await db(`votos/amostratec/${publico.localId}/amostratec_mecanica_tarde`, undefined, "GET");
  assert.equal(persistido.equipeId, id);
  assert.equal(typeof persistido.registradoEm, "number");
  await expect(eleitor.getByRole("dialog", { name: "Votação concluída!" })).toBeVisible();
  await proporcoes(eleitor, "conclusao");
  await eleitor.screenshot({ path: "test-results/conclusao.png", fullPage: true, animations: "disabled" });
  await eleitor.getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(eleitor.getByText("Todos os votos registrados ✓")).toBeVisible();
  await eleitor.screenshot({ path: "test-results/voto-sucesso.png", fullPage: true, animations: "disabled" });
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
    fullPage: true, animations: "disabled",
  });
  assert.ok(socketsPublicos.length <= 2, "Uma conexão compartilhada, com reconexão após reload.");
  assert.ok(transportesPublicos.every(caminho => ["/.lp", "/.ws"].includes(caminho)), "Somente transportes RTDB esperados.");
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
    fullPage: true, animations: "disabled",
  });
  await pagina.setViewportSize({ width: 390, height: 844 });
  await pagina.screenshot({ path: "test-results/dashboard-mobile.png", fullPage: true, animations: "disabled" });
  const novo = await conta("novo-perfil-visual");
  const contextoNovo = await navegador.newContext();
  const novoVisitante = await contextoNovo.newPage();
  observar(novoVisitante);
  await login(novoVisitante, novo, "/?predio=mecatronica");
  await expect(
    novoVisitante.getByRole("heading", { name: "Selecione o turno e o curso" }),
  ).toBeVisible();
  const perfilCriado = await db(`usuarios/${novo.localId}`, undefined, "GET");
  assert.equal(perfilCriado.perfil, "publico");
  assert.equal(perfilCriado.email, novo.email);
  const contextoGoogle = await navegador.newContext();
  const visitanteGoogle = await contextoGoogle.newPage();
  observar(visitanteGoogle);
  await visitanteGoogle.goto(origem);
  const [popupGoogle] = await Promise.all([
    visitanteGoogle.waitForEvent("popup"),
    visitanteGoogle.getByRole("button", { name: "Entrar com Google", exact: true }).click(),
  ]);
  await popupGoogle.locator("#add-account-button").click();
  await popupGoogle.locator("#email-input").fill("google-navegador@example.test");
  await popupGoogle.locator("#display-name-input").fill("Visitante Google simulado");
  await popupGoogle.getByRole("button", { name: /Sign in/i }).click();
  await expect(visitanteGoogle.getByRole("heading", { name: "Como funciona a votação?" })).toBeVisible();
  await visitanteGoogle.getByRole("button", { name: /Começar votação/ }).click();
  await expect(visitanteGoogle.getByRole("heading", { name: "Selecione o prédio" })).toBeVisible();
  await visitanteGoogle.getByRole("link", { name: /Mecatrônica/ }).click();
  await visitanteGoogle.getByRole("link", { name: /Mecânica/ }).click();
  await visitanteGoogle.getByRole("button", { name: "Votar neste projeto", exact: true }).click();
  await visitanteGoogle.getByRole("button", { name: "Confirmar voto", exact: true }).click();
  await expect(visitanteGoogle.getByText(/Voto registrado com sucesso/)).toBeVisible();
  const votosGoogle = await db("votos/amostratec", undefined, "GET");
  assert.equal(Object.keys(votosGoogle).length, 2);
  await expect(pagina.locator(".indicadores strong")).toHaveText(["2", "2", "2"]);
  // Progresso é confirmado pelo banco e recalculado sem F5.
  await eleitor.goto(origem + "/?predio=automotiva");
  await expect(eleitor.getByRole("heading", { name: "Selecione o turno e o curso" })).toBeVisible();
  await expect(eleitor.getByText("Automotiva", { exact: true })).toBeVisible();
  await eleitor.reload();
  await expect(eleitor.getByRole("heading", { name: "Selecione o turno e o curso" })).toBeVisible();
  await eleitor.getByRole("link", { name: "Voltar", exact: true }).click();
  await expect(eleitor.getByText("Todos os votos registrados ✓")).toBeVisible();
  const catNoite = "amostratec_mecanica_noite";
  await db(`categorias/${catNoite}`, { id: catNoite, eventoId: "amostratec", cursoId: "mecanica", turnoId: "noite", ativa: true, obrigatoria: false });
  await db("configuracoes/amostratec/categoriasPorCursoTurno/mecanica_noite", catNoite);
  await db(`configuracoes/amostratec/associacoes/automotiva/${catNoite}`, true);
  await expect(eleitor.getByText("Todos os votos registrados ✓")).toBeVisible();
  await db("equipes/projeto-noite", { id: "projeto-noite", eventoId: "amostratec", categoriaId: catNoite, predioId: "automotiva", ativa: true, nomeProjeto: "Projeto da noite", descricao: "Nova categoria durante a mostra", fotoUrl: "", criadoEm: 1, atualizadoEm: 1 });
  await expect(eleitor.getByText("1 de 2 votos registrados")).toBeVisible();
  await db(`configuracoes/amostratec/associacoes/mecatronica/${catNoite}`, true);
  await db("equipes/projeto-noite-2", { id: "projeto-noite-2", eventoId: "amostratec", categoriaId: catNoite, predioId: "mecatronica", ativa: true, nomeProjeto: "Mesmo curso nos dois prédios", descricao: "Categoria única", fotoUrl: "", criadoEm: 1, atualizadoEm: 1 });
  await expect(eleitor.getByText("1 de 2 votos registrados")).toBeVisible();
  await eleitor.getByRole("button", { name: "Sair", exact: true }).click();
  await login(eleitor, publico, "/?predio=automotiva");
  await expect(eleitor.getByText("1 de 2 votos registrados")).toBeVisible();
  await eleitor.getByRole("button", { name: "Noite", exact: true }).click();
  await eleitor.getByRole("link", { name: /Mecânica/ }).click();
  await eleitor.getByRole("button", { name: "Votar neste projeto", exact: true }).click();
  await eleitor.getByRole("button", { name: "Confirmar voto", exact: true }).click();
  await expect(eleitor.getByRole("dialog", { name: "Votação concluída!" })).toBeVisible();
  await eleitor.getByRole("button", { name: "Revisar os projetos" }).click();
  await expect(eleitor.getByText("Todos os votos registrados ✓")).toBeVisible();
  console.log("QR Automotiva, reload, logout, retomada, categoria vazia, nova equipe e categoria compartilhada aprovados.");
  await eleitor.getByRole("link", { name: "Voltar", exact: true }).click();
  await expect(eleitor.getByRole("heading", { name: "Como funciona a votação?" })).toBeVisible();
  await eleitor.getByRole("button", { name: "Voltar", exact: true }).click();
  await expect(eleitor.getByRole("heading", { name: "Bem-vindo(a)!" })).toBeVisible();
  assert.equal(Object.keys(await db(`votos/amostratec/${publico.localId}`, undefined, "GET")).length, 2, "Voltar ao login preserva votos.");
  // A limpeza só é exercitada nos emuladores, após as duas verificações.
  await expect(pagina.getByRole("button", { name: "Apagar votações e resultados", exact: true })).toBeDisabled();
  if (!(await pagina.locator(".controle-votacao").evaluate(d => d.open))) await pagina.locator(".controle-votacao > summary").click();
  await pagina.locator('[name="situacao"]').selectOption("pausado");
  await pagina.getByRole("button", { name: "Salvar controle da votação" }).click();
  await expect(pagina.locator(".resumo-votacao .situacao")).toHaveText("Pausada");
  await db("votos/anterior", { pessoa: { categoria: { legado: true } } });
  for (const raiz of ["rankings", "resumos", "agregacoes"]) await db(raiz, { amostratec: { total: 3 }, anterior: { total: 1 } });
  await db("auditoria/teste-limpeza", { operacao: "preservar" });
  const usuariosAntes = await db("usuarios", undefined, "GET");
  const projetosAntes = await db("equipes", undefined, "GET");
  const abrirLimpeza = () => pagina.getByRole("button", { name: "Apagar votações e resultados", exact: true }).click();
  await abrirLimpeza();
  await pagina.getByRole("button", { name: "Cancelar", exact: true }).click();
  assert.ok(await db("votos/amostratec", undefined, "GET"));
  await abrirLimpeza();
  await proporcoes(pagina, "limpeza-revisao");
  await expect(pagina.getByRole("button", { name: "Continuar para segunda verificação" })).toBeDisabled();
  await pagina.getByRole("dialog").getByRole("checkbox").check();
  await pagina.getByRole("button", { name: "Continuar para segunda verificação" }).click();
  await proporcoes(pagina, "limpeza-confirmacao");
  await expect(pagina.getByRole("button", { name: "Apagar definitivamente" })).toBeDisabled();
  await pagina.getByLabel("Digite APAGAR VOTACOES para confirmar").fill("APAGAR VOTACOES");
  await pagina.getByRole("button", { name: "Apagar definitivamente" }).click();
  await expect(pagina.getByRole("dialog")).toHaveCount(0);
  await expect(pagina.locator(".indicadores strong")).toHaveText(["4", "0", "0"]);
  for (const raiz of ["votos", "rankings", "resumos", "agregacoes"]) {
    assert.equal(await db(`${raiz}/amostratec`, undefined, "GET"), null);
    assert.ok(await db(`${raiz}/anterior`, undefined, "GET"));
  }
  await abrirLimpeza();
  await pagina.getByLabel("Votações a apagar").selectOption("todas");
  await pagina.getByRole("dialog").getByRole("checkbox").check();
  await pagina.getByRole("button", { name: "Continuar para segunda verificação" }).click();
  await pagina.getByLabel("Digite APAGAR VOTACOES para confirmar").fill("APAGAR VOTACOES");
  await pagina.getByRole("button", { name: "Apagar definitivamente" }).click();
  await expect(pagina.getByRole("dialog")).toHaveCount(0);
  for (const raiz of ["votos", "rankings", "resumos", "agregacoes"]) assert.equal(await db(raiz, undefined, "GET"), null);
  assert.deepEqual(await db("usuarios", undefined, "GET"), usuariosAntes);
  assert.deepEqual(await db("equipes", undefined, "GET"), projetosAntes);
  assert.deepEqual(await db("auditoria/teste-limpeza", undefined, "GET"), { operacao: "preservar" });
  console.log("Limpeza com duas verificações: edição atual e todas as edições aprovadas; usuários, projetos e auditoria preservados.");
  assert.deepEqual(proibidas, []);
  assert.deepEqual(erros, []);
  console.log(
    "Navegador Edge: login, Google simulado por popup e perfil novo, dashboard vazio, 2 QR Codes, cadastro/foto 1200x675, edição, voto persistido, recarregamento, ranking, CSV e larguras 320–1280 px aprovados. Visitante: conexão RTDB compartilhada para progresso e zero chamadas Functions/Storage.",
  );
} catch (erro) {
  await pagina
    ?.screenshot({ path: "test-results/falha.png", fullPage: true, animations: "disabled" })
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
