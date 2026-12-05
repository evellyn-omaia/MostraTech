// Apoio às suítes integradas: somente REST do Auth e do Database Emulator (sem Admin SDK).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
export const projeto = 'demo-amostratec-test';
export const ns = `${projeto}-default-rtdb`;
export const timestamp = { '.sv': 'timestamp' };
const authBase = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
export function exigirEmuladores() {
  assert.match(process.env.FIREBASE_DATABASE_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):9000$/);
  assert.ok(projeto.startsWith('demo-'), 'Somente projetos demo-* podem receber dados de teste.');
}
// Sem token: operador do emulador (prepara dados). Com token: cliente sujeito às Security Rules.
export function db(caminho, { method = 'GET', body, token } = {}) {
  return fetch(`http://127.0.0.1:9000/${caminho}.json?ns=${ns}${token ? '&auth=' + encodeURIComponent(token) : ''}`, {
    method, headers: { 'Content-Type': 'application/json', ...(!token ? { Authorization: 'Bearer owner' } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
export const ler = async (caminho, token) => (await db(caminho, { token })).json();
export const operador = (caminho, body, method = 'PUT') => db(caminho, { method, body }).then(async (r) => { assert.equal(r.status, 200, await r.text()); return r; });
export const escrever = (caminho, body, token, method = 'PUT') => db(caminho, { method, body, token });
// Atualização multi-caminho na raiz, igual à usada pelo frontend (tudo ou nada).
export const atualizar = (atualizacoes, token) => db('', { method: 'PATCH', body: atualizacoes, token });
export const sucesso = async (r) => assert.equal(r.status, 200, await r.text());
export const recusa = async (r) => assert.ok([401, 403].includes(r.status), `Esperava recusa, recebeu ${r.status}: ${await r.text()}`);
export async function carregarRegras() {
  await sucesso(await fetch(`http://127.0.0.1:9000/.settings/rules.json?ns=${ns}`, {
    method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: readFileSync(process.env.REGRAS_TESTE || new URL('../database.rules.json', import.meta.url), 'utf8') }));
}
async function auth(caminho, body, dono = false) {
  const r = await fetch(`${authBase}/${caminho}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(dono ? { Authorization: 'Bearer owner' } : {}) }, body: JSON.stringify(body) });
  assert.equal(r.status, 200, await r.clone().text());
  return r.json();
}
// Conta real no Auth Emulator; o token reflete e-mail e verificação atuais.
export async function conta({ dominio = 'example.test', verificado = true, local = crypto.randomUUID() } = {}) {
  const email = `${local}@${dominio}`.toLowerCase(), senha = 'Senha-teste-123!';
  const criada = await auth('accounts:signUp?key=fake', { email, password: senha, returnSecureToken: true });
  const u = { localId: criada.localId, email, senha };
  if (verificado) await alterarConta(u, { emailVerified: true });
  return entrar(u);
}
export async function alterarConta(u, dados) {
  await auth(`projects/${projeto}/accounts:update`, { localId: u.localId, ...dados }, true);
  if (dados.email) u.email = dados.email;
  return u;
}
export async function entrar(u) {
  const login = await auth('accounts:signInWithPassword?key=fake', { email: u.email, password: u.senha, returnSecureToken: true });
  return Object.assign(u, { idToken: login.idToken });
}
// Perfil como o frontend cria: dados derivados do próprio token.
export function perfilProprio(u, perfil, extra = {}) {
  return { id: u.localId, nome: 'Pessoa de teste', email: u.email, perfil, ativo: true, criadoEm: timestamp, ...extra };
}
export const verificacao = (u) => ({ email: u.email, registradoEm: timestamp });
export const indice = (categoria, predio, equipe, edicao = 'amostratec') => `configuracoes/${edicao}/projetosAtivos/${categoria}/${predio}/${equipe}`;
export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
