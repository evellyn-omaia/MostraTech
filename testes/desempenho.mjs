import {
  chromium,
  expect,
} from "../frontend/node_modules/@playwright/test/index.mjs";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile, readdir, stat } from "node:fs/promises";
import assert from "node:assert/strict";

assert.ok(
  process.env.FIREBASE_EMULATOR_HUB,
  "Execute pelo emulators:exec em projeto demo.",
);
const projeto = "demo-amostratec-test";
const origem = "http://127.0.0.1:5181";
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
    mostra: { edicaoId: "amostratec" },
    amostratec: {
      categoriasPorCursoTurno: { mecanica_tarde: "amostratec_mecanica_tarde" },
      associacoes: { mecatronica: { amostratec_mecanica_tarde: true } },
    },
  },
});

const alvo = process.env.FRONTEND_ALVO || "frontend";
const etiqueta = process.env.MEDICAO || "depois";
const modo = process.env.MODO_MEDICAO || "dev";
const env = {
  ...process.env,
  VITE_USE_EMULATORS: "true",
  VITE_FIREBASE_API_KEY: "fake",
  VITE_FIREBASE_PROJECT_ID: projeto,
  VITE_FIREBASE_AUTH_DOMAIN: `${projeto}.firebaseapp.com`,
  VITE_FIREBASE_DATABASE_URL: `https://${projeto}-default-rtdb.firebaseio.com`,
  VITE_PUBLIC_APP_URL: "https://mostratec-d6243.web.app",
};
const bin = new URL(
  "../frontend/node_modules/vite/bin/vite.js",
  import.meta.url,
).pathname.replace(/^\/(?:([A-Z]:))/i, "$1");
const dist = new URL(
  `../test-results/dist-${etiqueta}`,
  import.meta.url,
).pathname.replace(/^\/(?:([A-Z]:))/i, "$1");
await mkdir("test-results", { recursive: true });
if (modo === "producao") {
  const build = spawn(
    process.execPath,
    [
      bin,
      "build",
      alvo,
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
    ? [bin, "preview", alvo, "--outDir", dist]
    : [bin, alvo, "--bypass-lock"];
const servidor = spawn(
  process.execPath,
  [...args, "--host", "127.0.0.1", "--port", "5181", "--strictPort"],
  { env, windowsHide: true, stdio: "ignore" },
);
let navegador;
try {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origem)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  navegador = await chromium.launch({ channel: "msedge", headless: true });
  const resultados = [];
  for (let rodada = 0; rodada < 3; rodada++) {
    const contexto = await navegador.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    const pagina = await contexto.newPage();
    const rede = [],
      consultas = [],
      cancelamentos = [],
      sockets = [];
    pagina.on("request", (r) => {
      const u = new URL(r.url());
      if (u.port === "9000")
        rede.push({ metodo: r.method(), caminho: u.pathname });
    });
    pagina.on("websocket", (ws) => {
      if (new URL(ws.url()).port !== "9000") return;
      sockets.push(ws.url().split("?")[0]);
      ws.on("framesent", (f) => {
        try {
          const d = JSON.parse(String(f.payload))?.d;
          if (d?.a === "q") consultas.push(d.b.p);
          if (d?.a === "n") cancelamentos.push(d.b.p);
        } catch {}
      });
    });
    const inicio = performance.now();
    await pagina.goto(origem);
    await pagina.getByRole("button", { name: "Entrar", exact: true }).waitFor();
    const loginMs = performance.now() - inicio;
    await pagina
      .getByLabel("E-mail", { exact: true })
      .fill(administrador.email);
    await pagina.getByLabel("Senha", { exact: true }).fill(senha);
    const entrar = performance.now();
    await pagina.getByRole("button", { name: "Entrar", exact: true }).click();
    await pagina
      .getByRole("heading", { name: "Dashboard", exact: true })
      .waitFor();
    await pagina.waitForFunction(
      () => !document.body.innerText.includes("Carregando dados"),
    );
    await expect(pagina.locator(".indicadores strong")).toHaveText([
      "0",
      "0",
      "0",
    ]);
    await expect(
      pagina.getByRole("button", { name: "Exportar resultados" }),
    ).toBeEnabled();
    const autenticacaoDadosMs = performance.now() - entrar;
    await pagina.waitForTimeout(300);
    const marco = {
      http: rede.length,
      q: consultas.length,
      n: cancelamentos.length,
      sockets: sockets.length,
    };
    const navegacoes = [];
    for (let i = 0; i < 3; i++)
      for (const nome of [
        "Equipes",
        etiqueta === "antes" ? "Cursos" : "Organização",
        "Dashboard",
      ]) {
        const ms = await pagina.evaluate(async (nome) => {
          const a = [
            ...document.querySelectorAll('nav[aria-label="Administração"] a'),
          ].find((a) => a.textContent.trim() === nome);
          const inicio = performance.now();
          a.click();
          await new Promise((resolve) => {
            const checar = () => {
              if (
                [...document.querySelectorAll("h1")].some(
                  (h) => h.textContent === nome,
                )
              )
                requestAnimationFrame(() => resolve());
              else requestAnimationFrame(checar);
            };
            checar();
          });
          return performance.now() - inicio;
        }, nome);
        navegacoes.push({ pagina: nome, ms: Math.round(ms * 10) / 10 });
      }
    await pagina.waitForTimeout(300);
    const recursos = await pagina.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .filter((e) => e.initiatorType === "script" || e.name.endsWith(".js"))
        .map((e) => ({
          url: new URL(e.name).pathname,
          bytes: e.encodedBodySize,
          duracao: e.duration,
        })),
    );
    await pagina.screenshot({
      path: `test-results/${etiqueta}-${modo}.png`,
      fullPage: true,
    });
    resultados.push({
      loginMs: Math.round(loginMs),
      autenticacaoDadosMs: Math.round(autenticacaoDadosMs),
      marco,
      navegacoes,
      apos: {
        http: rede.length,
        q: consultas.length,
        n: cancelamentos.length,
        sockets: sockets.length,
      },
      rede,
      consultas,
      cancelamentos,
      recursos,
    });
    await contexto.close();
  }
  const bundles = [];
  if (modo === "producao")
    for (const nome of await readdir(dist + "/assets"))
      if (nome.endsWith(".js"))
        bundles.push({
          nome,
          bytes: (await stat(dist + "/assets/" + nome)).size,
        });
  await writeFile(
    `test-results/${etiqueta}-${modo}.json`,
    JSON.stringify({ etiqueta, modo, resultados, bundles }, null, 2),
  );
  console.log(
    JSON.stringify({
      etiqueta,
      modo,
      resultados: resultados.map(
        ({ recursos, rede, consultas, cancelamentos, ...r }) => r,
      ),
      bundles,
    }),
  );
} finally {
  await navegador?.close();
  servidor.kill();
}
