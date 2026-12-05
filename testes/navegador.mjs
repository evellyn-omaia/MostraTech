import {
  chromium,
  expect as expectativa,
} from "../frontend/node_modules/@playwright/test/index.mjs";
import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
// Inclui inicialização a frio das Functions no ambiente Windows de teste.
const expect = expectativa.configure({ timeout: 15000 });

assert.ok(
  process.env.FIREBASE_EMULATOR_HUB,
  "Execute pelo emulators:exec em projeto demo.",
);
const projeto = "demo-amostratec-test";
const origem = "http://127.0.0.1:5179";
const senha = "senha-teste-123";
const auth = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1";
async function conta(nome, dominio = 'example.test') {
  const email = `${nome}-${Date.now()}@${dominio}`;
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
      votacao: { situacao: 'planejamento', inicioVotacao: 0, fimVotacao: 0, regrasConfirmadas: false },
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
        "testes/servidor-estatico.mjs", dist, "5179",
      ]
    : ["frontend/node_modules/vite/bin/vite.js", "frontend", "--bypass-lock", "--host", "127.0.0.1", "--port", "5179", "--strictPort"];
const vite = spawn(
  process.execPath,
  args,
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
  if (modo === "producao") {
    const index = await (await fetch(origem)).text();
    for (const rota of ["/predios", "/categorias?predio=automotiva", "/equipes?predio=mecatronica&categoria=teste", "/admin", "/admin/equipes"]) {
      assert.equal(await (await fetch(origem + rota)).text(), index, `Fallback SPA: ${rota}`);
    }
    const assets = [...index.matchAll(/(?:src|href)="(\/assets\/[^"?]+)"/g)].map(m => m[1]);
    assert.ok(assets.length >= 2);
    for (const asset of assets) {
      const resposta = await fetch(origem + asset);
      assert.equal(resposta.status, 200);
      assert.ok(!resposta.headers.get("content-type").includes("text/html"), `Asset deve ser servido como arquivo: ${asset}`);
    }
    console.log("Build estático: rotas diretas, query de QR e assets aprovados.");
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
      // Plano Spark: nenhuma chamada a Cloud Functions (produção ou emulador) nem Storage.
      if (/cloudfunctions\.net|firebasestorage\.googleapis\.com|127\.0\.0\.1:5001\//.test(r.url()))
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
  await expect(pagina.locator(".indicadores strong")).toHaveText(["0","0","0","0","0","0","0"]);
  await pagina.screenshot({
    path: "test-results/dashboard-vazio.png",
    fullPage: true, animations: "disabled",
  });
  await proporcoes(pagina, "dashboard");
  // Gerenciar administradores: botão antes de Sair, listagem protegida e responsiva.
  const botoesCabecalho = await pagina.locator('.acoes-cabecalho button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') || b.textContent.trim()));
  assert.deepEqual(botoesCabecalho.slice(-2), ['Gerenciar administradores', 'Sair'], 'Gerenciar administradores fica imediatamente antes de Sair.');
  await pagina.getByRole('button', { name: 'Gerenciar administradores', exact: true }).click();
  await expect(pagina.getByRole('dialog').getByText(/\d+ resultados?/)).toBeVisible();
  await expect(pagina.getByRole('dialog').getByText('Já autorizado')).toBeVisible();
  await proporcoes(pagina, 'gerenciar-administradores');
  await pagina.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
  await expect(pagina.getByRole('heading',{name:'Dashboard',exact:true})).toBeVisible();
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
    .getByRole("button", { name: "Arquivar equipe", exact: true })
    .click();
  await pagina.getByRole("button", { name: "Confirmar arquivamento" }).click();
  await expect(temporaria).toHaveCount(0);
  await pagina.getByLabel('Filtrar situação das equipes').selectOption('arquivadas');
  await expect(
    temporaria.getByText("Arquivada", { exact: true }),
  ).toBeVisible();
  await pagina.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(pagina.getByRole("heading", { name: "Controle de votação", exact: true })).toBeVisible();
  assert.equal(await pagina.locator('[name="situacao"]').count(), 0, "Sem seletor manual de situação.");
  // Horário de São Paulo, independente do fuso do navegador.
  const horario = (valor) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .format(new Date(valor)).replace(" ", "T");
  await pagina.getByLabel("Data e horário de início").fill(horario(Date.now() - 120000));
  await pagina.getByLabel("Data e horário de encerramento").fill(horario(Date.now() + 1200000));
  await expect(pagina.locator(".verificacoes .pendente")).toHaveCount(0);
  await proporcoes(pagina, "controle-votacao");
  await pagina.getByRole("button", { name: "Salvar horários" }).click();
  await expect(pagina.getByText(/Horários salvos/)).toBeVisible();
  await expect(pagina.locator(".estado-votacao")).toHaveText("Aberta");
  await expect(pagina.getByText("Encerra em")).toBeVisible();
  // A verificação incluiu no índice as equipes cadastradas antes desta versão.
  assert.ok(Object.keys((await db("configuracoes/amostratec/projetosAtivos", undefined, "GET")) || {}).length > 0);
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
  await expect(pagina.locator(".indicadores strong")).toHaveText(["2","1","1","1","0","1","0"]);
  // Exportação: menu com XLSX, PDF e CSV gerados no navegador (sem Functions nem APIs externas).
  async function exportar(opcao) {
    await pagina.getByRole("button", { name: "Exportar resultados" }).click();
    const baixar = pagina.waitForEvent("download");
    await pagina.getByRole("button", { name: opcao, exact: true }).click();
    const arquivo = await baixar;
    return { nome: arquivo.suggestedFilename(), dados: await readFile(await arquivo.path()) };
  }
  const download = await exportar("Exportar CSV (.csv)");
  assert.equal(download.nome, "amostratec-resultados.csv");
  const csv = download.dados.toString('utf8');
  assert.ok(csv.startsWith("﻿"), "CSV com BOM UTF-8.");
  for (const campo of ['Classificação popular','Classificação dos professores','Classificação geral','Percentual dos professores']) assert.ok(csv.includes(campo));
  const planilha = await exportar("Exportar Excel (.xlsx)");
  assert.equal(planilha.nome, "amostratec-resultados.xlsx");
  assert.equal(planilha.dados.subarray(0, 2).toString("latin1"), "PK", "XLSX é um pacote ZIP válido.");
  // Conteúdo compactado: abas, formatação e cálculos são verificados nos testes unitários (leitura com ExcelJS).
  assert.ok(planilha.dados.includes(Buffer.from("xl/workbook.xml")) && planilha.dados.length > 5000, "XLSX com pasta de trabalho.");
  const relatorioPdf = await exportar("Exportar PDF (.pdf)");
  assert.equal(relatorioPdf.nome, "amostratec-resultados.pdf");
  const textoPdf = new TextDecoder("windows-1252").decode(relatorioPdf.dados);
  assert.ok(textoPdf.startsWith("%PDF-") && textoPdf.includes("Mostra Técnica — Relatório de resultados") && textoPdf.includes("RELATÓRIO PARCIAL"));
  await pagina.getByRole("button", { name: "Exportar resultados" }).click();
  await pagina.getByRole("radio", { name: "Exportar somente os resultados filtrados" }).check();
  const baixarFiltrado = pagina.waitForEvent("download");
  await pagina.getByRole("button", { name: "Exportar CSV (.csv)", exact: true }).click();
  assert.equal((await baixarFiltrado).suggestedFilename(), "amostratec-resultados-filtrados.csv");
  console.log("Exportação XLSX, PDF e CSV (todos e filtrados) gerada no navegador aprovada.");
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
  await expect(pagina.locator(".indicadores strong")).toHaveText(["2","2","2","2","0","2","0"]);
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
  // Novo cadastro pela UI após votos existentes, sem escrever na produção.
  const votosAntesCadastro = await db("votos", undefined, "GET");
  await pagina.setViewportSize({ width: 1280, height: 900 });
  await pagina.getByRole("link", { name: "Equipes", exact: true }).click();
  await pagina.getByRole("button", { name: "Adicionar equipe", exact: true }).click();
  await pagina.getByLabel("Nome do projeto", { exact: true }).fill("Equipe cadastrada durante votação");
  await pagina.getByLabel("Breve descrição", { exact: true }).fill("Cadastro com votação aberta e votos preservados.");
  const dialogoCadastro = pagina.getByRole("dialog");
  await dialogoCadastro.locator("select").nth(0).selectOption("mecatronica");
  await dialogoCadastro.locator("select").nth(1).selectOption("mecanica");
  await dialogoCadastro.locator("select").nth(2).selectOption("tarde");
  await pagina.getByRole("button", { name: "Salvar equipe", exact: true }).click();
  await expect(pagina.getByRole("dialog")).toHaveCount(0);
  await expect(pagina.getByRole("heading", { name: "Equipe cadastrada durante votação", exact: true })).toBeVisible();
  assert.deepEqual(await db("votos", undefined, "GET"), votosAntesCadastro);
  await pagina.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(pagina.locator(".indicadores strong")).toHaveText(["5","2","3","2","0","3","0"]);
  console.log("Cadastro administrativo durante votação aberta aprovado; votos preservados.");
  // Associações editáveis com votação aberta e votos: desativar pede confirmação e preserva tudo.
  const antesAssociacao = { votos: await db("votos", undefined, "GET"), equipes: await db("equipes", undefined, "GET") };
  // Visitante permanece na lista da categoria; as mudanças chegam em tempo real, sem recarregar.
  await visitanteGoogle.goto(origem + `/equipes?predio=automotiva&categoria=${catNoite}`);
  const projetoAssociacao = visitanteGoogle.locator(".card-projeto").filter({ hasText: "Projeto da noite" });
  const telaAssociacao = (ativa) => ativa ? expect(projetoAssociacao).toBeVisible() : expect(projetoAssociacao).toHaveCount(0);
  await telaAssociacao(true);
  await pagina.getByRole("link", { name: "Organização", exact: true }).click();
  await expect(pagina.getByText(/preservam os votos já\s+registrados/)).toBeVisible();
  const caixaNoite = pagina.getByRole("checkbox", { name: "Automotiva · Mecânica · Noite", exact: true });
  await expect(caixaNoite).toBeEnabled();
  await expect(caixaNoite).toBeChecked();
  await caixaNoite.click();
  const dialogoAssociacao = pagina.getByRole("dialog", { name: "Desativar associação" });
  await expect(dialogoAssociacao).toContainText("1 equipe cadastrada");
  await dialogoAssociacao.getByRole("button", { name: "Desativar associação", exact: true }).click();
  await expect(pagina.getByText("Associação desativada. Os votos já registrados foram preservados.")).toBeVisible();
  await expect(caixaNoite).not.toBeChecked();
  assert.equal(await db(`configuracoes/amostratec/associacoes/automotiva/${catNoite}`, undefined, "GET"), false);
  assert.equal(await db(`configuracoes/amostratec/projetosAtivos/${catNoite}/automotiva`, undefined, "GET"), null);
  assert.deepEqual(await db("votos", undefined, "GET"), antesAssociacao.votos);
  assert.deepEqual(await db("equipes", undefined, "GET"), antesAssociacao.equipes);
  // Visitante sem voto na categoria: o projeto da associação desativada some do fluxo em tempo real.
  await telaAssociacao(false);
  await caixaNoite.click();
  await expect(pagina.getByText("Associação ativada. Os projetos ativos já podem receber votos.")).toBeVisible();
  await expect(caixaNoite).toBeChecked();
  assert.equal(await db(`configuracoes/amostratec/projetosAtivos/${catNoite}/automotiva/projeto-noite`, undefined, "GET"), true);
  await telaAssociacao(true);
  assert.deepEqual(await db("votos", undefined, "GET"), antesAssociacao.votos);
  await pagina.getByRole("link", { name: "Dashboard", exact: true }).click();
  console.log("Associações com votação aberta: desativação confirmada, reativação, fluxo do visitante e votos preservados aprovados.");
  const docente = await conta('docente-visual', 'docente.senai.br');
  const contextoDocente = await navegador.newContext({viewport:{width:390,height:844}});
  const telaDocente = await contextoDocente.newPage(); observar(telaDocente);
  await login(telaDocente,docente);
  await expect(telaDocente.getByText('Professor — Júri Técnico',{exact:true})).toBeVisible();
  assert.equal(await telaDocente.getByRole('button',{name:'Gerenciar administradores',exact:true}).count(),0);
  await telaDocente.goto(origem+'/equipes?predio=mecatronica&categoria=amostratec_mecanica_tarde');
  const projetoDocente=telaDocente.locator('.card-projeto').filter({hasText:'Equipe cadastrada durante votação'});
  await projetoDocente.getByRole('button',{name:'Votar neste projeto',exact:true}).click();
  await telaDocente.getByRole('button',{name:'Confirmar voto',exact:true}).click();
  await expect(projetoDocente.getByRole('button',{name:'Voto confirmado',exact:true})).toBeVisible();
  assert.equal((await db(`votos/amostratec/${docente.localId}/amostratec_mecanica_tarde`,undefined,'GET')).perfilVotante,'professor');
  await pagina.getByLabel('Modalidade de classificação').selectOption('professor');
  const resultadoDocente=pagina.getByLabel('Resultado de Equipe cadastrada durante votação',{exact:true});
  await expect(resultadoDocente).toContainText('1º');
  await expect(resultadoDocente).toContainText('100.0%');
  await expect(resultadoDocente).toContainText('Público: 0 · Professores: 1 · Total: 1');
  await proporcoes(pagina,'ranking-professores');
  await pagina.getByLabel('Modalidade de classificação').selectOption('publico');
  await expect(resultadoDocente).toContainText('0.0%');
  await pagina.getByLabel('Modalidade de classificação').selectOption('geral');
  await expect(resultadoDocente).toContainText('2º');
  console.log('Professor: identificação automática, login, voto técnico, ranking em tempo real e modalidades independentes aprovados.');
  // Promoção do professor pela interface: sem nova conta, senha ou sessão; voto histórico preservado.
  const votoDocente = await db(`votos/amostratec/${docente.localId}/amostratec_mecanica_tarde`, undefined, 'GET');
  await pagina.setViewportSize({ width: 1280, height: 900 });
  await pagina.getByRole('button', { name: 'Gerenciar administradores', exact: true }).click();
  const dialogoAdmin = pagina.getByRole('dialog');
  await dialogoAdmin.getByLabel('Pesquisar').fill(docente.email);
  await expect(dialogoAdmin.getByText('1 resultado')).toBeVisible();
  await expect(dialogoAdmin.getByText('E-mail verificado')).toBeVisible();
  await dialogoAdmin.getByRole('button', { name: 'Tornar administrador' }).click();
  await expect(dialogoAdmin.getByText('Conceder acesso administrativo?')).toBeVisible();
  await dialogoAdmin.getByRole('button', { name: 'Confirmar autorização' }).click();
  await expect(dialogoAdmin.getByText(/agora é administrador/)).toBeVisible();
  await expect(dialogoAdmin.getByText('Já autorizado')).toBeVisible();
  await dialogoAdmin.getByRole('button', { name: 'Fechar' }).click();
  const promovido = await db(`usuarios/${docente.localId}`, undefined, 'GET');
  assert.equal(promovido.perfil, 'administrador');
  assert.equal(promovido.email, docente.email);
  assert.deepEqual(await db(`votos/amostratec/${docente.localId}/amostratec_mecanica_tarde`, undefined, 'GET'), votoDocente);
  await expect(telaDocente.getByText('Administrador', { exact: true })).toBeVisible({ timeout: 15000 });
  await expect(resultadoDocente).toContainText('Professores: 1');
  console.log('Promoção de professor a administrador pela interface aprovada; voto histórico e ranking preservados.');
  // Controle: pausa vira retomada; encerramento exige confirmação e é definitivo.
  await pagina.getByRole('button', { name: 'Pausar votação' }).click();
  await expect(pagina.locator('.estado-votacao')).toHaveText('Pausada');
  await pagina.getByRole('button', { name: 'Retomar votação' }).click();
  await expect(pagina.locator('.estado-votacao')).toHaveText('Aberta');
  await pagina.getByRole('button', { name: 'Encerrar votação' }).click();
  await pagina.getByRole('button', { name: 'Confirmar encerramento' }).click();
  await expect(pagina.locator('.estado-votacao')).toHaveText('Encerrada');
  for (const nome of ['Pausar votação', 'Encerrar votação', 'Salvar horários']) await expect(pagina.getByRole('button', { name: nome })).toBeDisabled();
  assert.equal((await db('configuracoes/amostratec/votacao', undefined, 'GET')).situacao, 'encerrado');
  await pagina.screenshot({ path: 'test-results/controle-encerrado.png', fullPage: true, animations: 'disabled' });
  console.log('Controle de votação: pausa, retomada e encerramento confirmados aprovados.');
  assert.deepEqual(proibidas, []);
  assert.deepEqual(erros, []);
  console.log(
    "Navegador Edge: login, Google simulado, perfis público/docente, dashboard, QR Codes, cadastro/foto, edição, voto gravado diretamente e validado pelas regras, recarregamento, ranking, CSV e responsividade aprovados. Leituras RTDB compartilhadas, sem Storage.",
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
