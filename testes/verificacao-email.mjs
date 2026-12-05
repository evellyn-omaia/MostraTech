// Verificação de e-mail na página de instruções, de ponta a ponta no Auth e Database Emulator:
// reenvio, confirmação sem novo login, sincronização do perfil, professores e liberação da votação.
import { chromium, expect as expectativa } from "../frontend/node_modules/@playwright/test/index.mjs";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const expect = expectativa.configure({ timeout: 15000 });
assert.ok(process.env.FIREBASE_EMULATOR_HUB, "Execute pelo emulators:exec em projeto demo.");
const projeto = "demo-amostratec-test";
const origem = "http://127.0.0.1:5180";
const senha = "senha-teste-123";
const auth = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1";
const ns = `${projeto}-default-rtdb`;
async function authPost(caminho, body, dono = false) {
  const r = await fetch(`${auth}/${caminho}`, { method: "POST", body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", ...(dono ? { Authorization: "Bearer owner" } : {}) } });
  assert.equal(r.status, 200, await r.clone().text());
  return r.json();
}
async function conta(nome, dominio = "example.test", verificado = false) {
  const email = `${nome}-${Date.now()}@${dominio}`;
  const dados = await authPost("accounts:signUp?key=fake", { email, password: senha, returnSecureToken: true });
  if (verificado) await authPost(`projects/${projeto}/accounts:update`, { localId: dados.localId, emailVerified: true }, true);
  return { ...dados, email };
}
async function db(caminho, body, method = "PUT", token) {
  const r = await fetch(`http://127.0.0.1:9000/${caminho}.json?ns=${ns}${token ? "&auth=" + token : ""}`, {
    method, headers: { "Content-Type": "application/json", ...(token ? {} : { Authorization: "Bearer owner" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, dados: await r.json().catch(() => null) };
}
const ler = async (caminho) => (await db(caminho, undefined, "GET")).dados;
await fetch(`http://127.0.0.1:9000/.settings/rules.json?ns=${ns}`, { method: "PUT", headers: { Authorization: "Bearer owner" },
  body: await readFile(new URL("../database.rules.json", import.meta.url), "utf8") });
const CAT = "amostratec_mecanica_tarde";
const admin = await conta("admin-legado"), visitante = await conta("visitante"), docente = await conta("docente", "docente.senai.br");
const perfilAdmin = { id: admin.localId, nome: "Admin legado", email: admin.email, perfil: "administrador", ativo: true, criadoEm: 1 };
await db("", {
  usuarios: { [admin.localId]: perfilAdmin },
  predios: { mecatronica: { id: "mecatronica", nome: "Mecatrônica", ativo: true }, automotiva: { id: "automotiva", nome: "Automotiva", ativo: true } },
  cursos: { mecanica: { id: "mecanica", nome: "Mecânica", ativo: true } },
  turnos: { tarde: { id: "tarde", nome: "Tarde", ativo: true }, noite: { id: "noite", nome: "Noite", ativo: true } },
  categorias: { [CAT]: { id: CAT, eventoId: "amostratec", cursoId: "mecanica", turnoId: "tarde", ativa: true, obrigatoria: false } },
  equipes: { projeto: { id: "projeto", eventoId: "amostratec", categoriaId: CAT, predioId: "mecatronica", ativa: true, nomeProjeto: "Projeto verificado",
    descricao: "Projeto de teste", fotoUrl: "", criadoEm: 1, atualizadoEm: 1 } },
  configuracoes: { amostratec: {
    votacao: { situacao: "aberto", inicioVotacao: Date.now() - 60000, fimVotacao: Date.now() + 3600000, regrasConfirmadas: true },
    categoriasPorCursoTurno: { mecanica_tarde: CAT }, associacoes: { mecatronica: { [CAT]: true } },
    projetosAtivos: { [CAT]: { mecatronica: { projeto: true } } } } },
});
const env = { ...process.env, VITE_USE_EMULATORS: "true", VITE_FIREBASE_API_KEY: "fake", VITE_FIREBASE_PROJECT_ID: projeto,
  VITE_FIREBASE_AUTH_DOMAIN: `${projeto}.firebaseapp.com`, VITE_FIREBASE_DATABASE_URL: `https://${ns}.firebaseio.com`,
  VITE_PUBLIC_APP_URL: "https://mostratec-d6243.web.app" };
const vite = spawn(process.execPath, ["frontend/node_modules/vite/bin/vite.js", "frontend", "--bypass-lock", "--host", "127.0.0.1", "--port", "5180", "--strictPort"],
  { cwd: process.cwd(), windowsHide: true, stdio: "ignore", env });
let navegador, pagina;
const erros = [];
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(origem)).ok) break; } catch { /* aguardando */ } await new Promise((r) => setTimeout(r, 250)); }
  navegador = await chromium.launch({ channel: "msedge", headless: true });
  async function entrar(c, largura = 390) {
    const contexto = await navegador.newContext({ viewport: { width: largura, height: 844 } });
    const p = await contexto.newPage();
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => erros.push(e.message));
    await p.goto(origem + "/");
    await p.getByLabel("E-mail", { exact: true }).fill(c.email);
    await p.getByLabel("Senha", { exact: true }).fill(senha);
    await p.getByRole("button", { name: "Entrar", exact: true }).click();
    return p;
  }
  // 1. Visitante não verificado: acessa as instruções, vê a verificação e não consegue iniciar a votação.
  pagina = await entrar(visitante);
  await expect(pagina.getByRole("heading", { name: "Como funciona a votação?" })).toBeVisible();
  const secao = pagina.locator(".verificacao-email");
  await expect(secao.getByRole("heading", { name: "Confirme seu e-mail" })).toBeVisible();
  await expect(secao.locator("ol li")).toHaveText(["Acesse sua caixa de entrada.", "Localize o e-mail de confirmação.", "Clique no link de verificação.", "Retorne ao MostraTech."]);
  await expect(secao.getByText(/caixa de spam/)).toBeVisible();
  await expect(pagina.getByRole("button", { name: /Começar votação/ })).toBeDisabled();
  const largura = await pagina.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(largura <= 390, `Sem rolagem horizontal no celular: ${largura}`);
  await pagina.goto(origem + `/equipes?predio=mecatronica&categoria=${CAT}`);
  await expect(pagina.getByRole("heading", { name: "Confirme seu e-mail" })).toBeVisible();
  assert.equal(await pagina.getByRole("button", { name: "Votar neste projeto" }).count(), 0, "Rota direta não contorna a verificação.");
  let perfil = await ler(`usuarios/${visitante.localId}`);
  assert.equal(perfil.perfil, "publico");
  assert.equal(perfil.verificacaoEmail, undefined);
  // Security Rules: voto de conta não verificada é recusado mesmo fora da interface.
  const tokenNaoVerificado = (await authPost("accounts:signInWithPassword?key=fake", { email: visitante.email, password: senha, returnSecureToken: true })).idToken;
  const voto = { eventoId: "amostratec", usuarioId: visitante.localId, categoriaId: CAT, equipeId: "projeto", cursoId: "mecanica", turnoId: "tarde",
    predioId: "mecatronica", perfilVotante: "publico", registradoEm: { ".sv": "timestamp" } };
  assert.ok([401, 403].includes((await db(`votos/amostratec/${visitante.localId}/${CAT}`, voto, "PUT", tokenNaoVerificado)).status), "Regras recusam voto sem e-mail verificado.");
  console.log("Conta não verificada: instruções acessíveis, votação bloqueada na interface e nas regras aprovado.");
  // 2. "Já confirmei" antes de confirmar: explica o que falta.
  await secao.getByRole("button", { name: "Já confirmei meu e-mail" }).click();
  await expect(secao.getByText(/Ainda não identificamos a confirmação/)).toBeVisible();
  // 3. Reenvio real pelo Firebase Authentication e intervalo de 60 s.
  await secao.getByRole("button", { name: "Reenviar e-mail", exact: true }).click();
  await expect(secao.getByText(new RegExp(`E-mail reenviado para ${visitante.email.replace(/[.]/g, "\\.")}`))).toBeVisible();
  await expect(secao.getByRole("button", { name: /Reenviar e-mail \(\d+ s\)/ })).toBeDisabled();
  await pagina.reload();
  await expect(pagina.getByRole("button", { name: /Reenviar e-mail \(\d+ s\)/ })).toBeDisabled();
  const codigos = (await (await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${projeto}/oobCodes`)).json()).oobCodes
    .filter((c) => c.email === visitante.email && c.requestType === "VERIFY_EMAIL");
  assert.equal(codigos.length, 1, "Exatamente um e-mail de verificação enviado.");
  console.log("Reenvio com sendEmailVerification e intervalo de 60 s (inclusive após recarregar) aprovado.");
  // 4. Clicar no link (aplica o código enviado) e confirmar sem novo login.
  await authPost("accounts:update?key=fake", { oobCode: codigos[0].oobCode });
  await pagina.getByRole("button", { name: "Já confirmei meu e-mail" }).click();
  await expect(pagina.locator(".email-verificado")).toHaveText("E-mail verificado com sucesso.");
  await expect(pagina.locator(".verificacao-email")).toHaveCount(0);
  await expect(pagina.getByRole("button", { name: /Começar votação/ })).toBeEnabled();
  perfil = await ler(`usuarios/${visitante.localId}`);
  assert.equal(perfil.perfil, "publico");
  assert.equal(perfil.verificacaoEmail?.email, visitante.email);
  await pagina.getByRole("button", { name: /Começar votação/ }).click();
  // O prédio do QR (já na URL) é preservado: segue direto para turno e curso.
  await expect(pagina.getByRole("heading", { name: "Selecione o turno e o curso" })).toBeVisible();
  await pagina.getByRole("link", { name: /Mecânica/ }).click();
  await pagina.getByRole("button", { name: "Votar neste projeto", exact: true }).click();
  await pagina.getByRole("button", { name: "Confirmar voto", exact: true }).click();
  await expect(pagina.getByText(/Voto registrado com sucesso/)).toBeVisible();
  assert.equal((await ler(`votos/amostratec/${visitante.localId}/${CAT}`)).perfilVotante, "publico");
  console.log("Confirmação sem novo login: token renovado, perfil sincronizado, votação liberada e voto registrado aprovados.");
  // 5. Docente: e-mail institucional confirmado vira professor automaticamente.
  const telaDocente = await entrar(docente, 1280);
  await expect(telaDocente.getByRole("heading", { name: "Confirme seu e-mail" })).toBeVisible();
  assert.equal((await ler(`usuarios/${docente.localId}`)).perfil, "publico");
  await authPost(`projects/${projeto}/accounts:update`, { localId: docente.localId, emailVerified: true }, true);
  await telaDocente.getByRole("button", { name: "Já confirmei meu e-mail" }).click();
  await expect(telaDocente.locator(".email-verificado")).toHaveText("E-mail institucional confirmado. Perfil de professor identificado.");
  await expect(telaDocente.getByText("Professor — Júri Técnico", { exact: true })).toBeVisible();
  const perfilDocente = await ler(`usuarios/${docente.localId}`);
  assert.equal(perfilDocente.perfil, "professor");
  assert.equal(perfilDocente.verificacaoEmail?.email, docente.email);
  console.log("Docente: e-mail institucional confirmado e perfil de professor identificado sem novo login aprovado.");
  // 6. Administrador existente com e-mail não verificado: preservado e sem página de verificação.
  const telaAdmin = await entrar(admin, 1280);
  await expect(telaAdmin.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  assert.equal(await telaAdmin.getByText("Confirme seu e-mail").count(), 0);
  assert.deepEqual(await ler(`usuarios/${admin.localId}`), perfilAdmin);
  console.log("Administrador existente preservado aprovado.");
  assert.deepEqual(erros, [], `Erros de página: ${erros.join(" | ")}`);
  console.log("Verificação de e-mail: todos os cenários aprovados.");
} catch (erro) {
  console.error(await pagina?.locator("body").innerText().catch(() => ""));
  throw erro;
} finally {
  await navegador?.close();
  vite.kill();
}
