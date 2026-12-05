import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { ProvedorSessao, useSessao } from "../autenticacao/Sessao";
import { identificarPerfil } from "../servicos/perfil";
import { onAuthStateChanged } from "firebase/auth";
import type { User } from "firebase/auth";
import { useRegistro } from "../servicos/dados";
import { requisitar } from "../servicos/rest";
vi.mock("../configuracoes/firebase", () => ({ autenticacao: {} }));
vi.mock("../servicos/dados", () => ({ useRegistro: vi.fn() }));
vi.mock("../servicos/registros", () => ({ limparRegistros: vi.fn() }));
vi.mock("../servicos/rest", () => ({ requisitar: vi.fn(), horarioServidor: { ".sv": "timestamp" } }));
vi.mock("firebase/auth", () => ({ onAuthStateChanged: vi.fn() }));
function Estado() {
  const sessao = useSessao();
  return <p>{sessao.carregando ? "Carregando" : sessao.erro ? sessao.erro : sessao.conta ? `${sessao.conta.uid} · ${sessao.usuario?.perfil}` : sessao.erro || "Sem sessão"}</p>;
}
function conta(dados: Partial<User> & { uid: string }, claims: Record<string, unknown> = {}) {
  return { displayName: "Pessoa", email: `${dados.uid}@example.test`, emailVerified: true, reload: vi.fn().mockResolvedValue(undefined),
    getIdToken: vi.fn().mockResolvedValue("token"),
    getIdTokenResult: vi.fn().mockResolvedValue({ claims: { email: dados.email ?? `${dados.uid}@example.test`, email_verified: dados.emailVerified ?? true, ...claims } }),
    ...dados } as unknown as User;
}
// Banco simulado: GET devolve o registro atual; PUT/PATCH o atualizam.
function banco(inicial: Record<string, unknown> | null) {
  let atual = inicial;
  vi.mocked(requisitar).mockImplementation(async (_caminho, metodo = "GET", corpo) => {
    if (metodo === "PUT") atual = corpo as Record<string, unknown>;
    if (metodo === "PATCH") atual = Object.fromEntries(Object.entries({ ...atual, ...(corpo as object) }).filter(([, v]) => v !== null));
    return metodo === "GET" ? atual : corpo;
  });
  return () => atual;
}
const escritas = () => vi.mocked(requisitar).mock.calls.filter(([, metodo]) => metodo && metodo !== "GET");
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useRegistro).mockReturnValue({ dados: null, erro: "", carregando: false, atualizando: false, confirmado: true } as never);
});
afterEach(cleanup);
it("novo visitante cria o próprio perfil público com verificação vinculada ao e-mail", async () => {
  const estado = banco(null);
  await identificarPerfil(conta({ uid: "visitante" }));
  expect(estado()).toMatchObject({ id: "visitante", perfil: "publico", ativo: true, email: "visitante@example.test",
    verificacaoEmail: { email: "visitante@example.test" }, criadoEm: { ".sv": "timestamp" } });
});
it("e-mail exato @docente.senai.br verificado identifica professor; não verificado ou subdomínio permanece público", async () => {
  let estado = banco(null);
  await identificarPerfil(conta({ uid: "d1", email: "ana@docente.senai.br" }));
  expect(estado()).toMatchObject({ perfil: "professor" });
  estado = banco(null);
  await identificarPerfil(conta({ uid: "d2", email: "ana@docente.senai.br", emailVerified: false }));
  expect(estado()).toMatchObject({ perfil: "publico" });
  expect(estado()).not.toHaveProperty("verificacaoEmail");
  estado = banco(null);
  await identificarPerfil(conta({ uid: "d3", email: "ana@x.docente.senai.br" }));
  expect(estado()).toMatchObject({ perfil: "publico" });
});
it("token desatualizado após confirmar o e-mail é renovado antes da identificação", async () => {
  banco(null);
  const c = conta({ uid: "renovar", email: "r@docente.senai.br" }, { email_verified: false });
  await identificarPerfil(c);
  expect(c.getIdToken).toHaveBeenCalledWith(true);
});
it("administrador existente nunca é rebaixado, mesmo com e-mail institucional", async () => {
  const admin = { id: "adm", nome: "Admin", email: "adm@docente.senai.br", perfil: "administrador", ativo: true, criadoEm: 1 };
  const estado = banco(admin);
  await identificarPerfil(conta({ uid: "adm", email: "adm@docente.senai.br" }));
  expect(estado()).toEqual(admin);
  expect(escritas()).toHaveLength(0);
});
it("conta inativa é preservada sem alterações", async () => {
  const inativa = { id: "ina", nome: "Inativa", email: "ina@example.test", perfil: "publico", ativo: false, criadoEm: 1 };
  banco(inativa);
  await identificarPerfil(conta({ uid: "ina", email: "ina@docente.senai.br" }));
  expect(escritas()).toHaveLength(0);
});
it("troca de e-mail institucional para pessoal rebaixa professor a público e remove a verificação antiga", async () => {
  const estado = banco({ id: "p", nome: "P", email: "p@docente.senai.br", perfil: "professor", ativo: true, criadoEm: 1,
    verificacaoEmail: { email: "p@docente.senai.br", registradoEm: 1 } });
  await identificarPerfil(conta({ uid: "p", email: "p@example.test", emailVerified: false }));
  expect(estado()).toMatchObject({ perfil: "publico", email: "p@example.test" });
  expect(estado()).not.toHaveProperty("verificacaoEmail");
});
it("aguarda identificação antes de liberar o fluxo", async () => {
  let liberar!: () => void;
  const pronto = new Promise<void>((r) => { liberar = r; });
  banco({ id: "docente", perfil: "professor", ativo: true, email: "docente@example.test", nome: "D", criadoEm: 1 });
  const original = vi.mocked(requisitar).getMockImplementation()!;
  vi.mocked(requisitar).mockImplementation(async (...a) => { await pronto; return original(...a); });
  vi.mocked(onAuthStateChanged).mockImplementation((_auth, callback) => {
    if (typeof callback === "function") callback(conta({ uid: "docente", email: "docente@docente.senai.br" }));
    return vi.fn();
  });
  render(<ProvedorSessao><Estado /></ProvedorSessao>);
  expect(screen.getByText("Carregando")).toBeTruthy();
  await act(async () => liberar());
  await waitFor(() => expect(screen.getByText("docente · professor")).toBeTruthy());
});
it("falha de conexão na identificação mostra erro recuperável", async () => {
  vi.mocked(requisitar).mockRejectedValue(Error("offline"));
  vi.mocked(onAuthStateChanged).mockImplementation((_auth, callback) => {
    if (typeof callback === "function") callback(conta({ uid: "x" }));
    return vi.fn();
  });
  render(<ProvedorSessao><Estado /></ProvedorSessao>);
  await waitFor(() => expect(screen.getByText(/Não foi possível identificar seu perfil/)).toBeTruthy());
});
it("sem conta autenticada não consulta o perfil e encerra carregamento", async () => {
  vi.mocked(onAuthStateChanged).mockImplementation((_auth, callback) => {
    if (typeof callback === "function") callback(null);
    return vi.fn();
  });
  render(<ProvedorSessao><Estado /></ProvedorSessao>);
  await waitFor(() => expect(screen.getByText("Sem sessão")).toBeTruthy());
  expect(useRegistro).toHaveBeenCalledWith(null, true);
  expect(requisitar).not.toHaveBeenCalled();
});
