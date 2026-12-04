import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { consultar, invalidar, limparCache, requisitar } from "../servicos/rest";
const conta = vi.hoisted(() => ({
  currentUser: { uid: "a", getIdToken: async () => "token-demo" } as {
    uid: string;
    getIdToken: () => Promise<string>;
  } | null,
}));
vi.mock("../configuracoes/firebase", () => ({
  autenticacao: conta,
  emuladoresAtivos: false,
}));
beforeEach(() => {
  limparCache();
  conta.currentUser = { uid: "a", getIdToken: async () => "token-demo" };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ nome: "A" }))),
  );
});
afterEach(() => vi.unstubAllGlobals());
it("aceita apenas o PATCH de limpeza nas quatro raízes permitidas", async () => {
  await requisitar("", "PATCH", { votos: null, rankings: null, resumos: null, agregacoes: null });
  expect(fetch).toHaveBeenCalledTimes(1);
  await expect(requisitar("", "PATCH", { votos: null, rankings: null, resumos: null, usuarios: null })).rejects.toThrow("Caminho inválido");
  await expect(requisitar("", "DELETE")).rejects.toThrow("Caminho inválido");
  expect(fetch).toHaveBeenCalledTimes(1);
});
it("deduplica GETs, usa cache e invalida especificamente", async () => {
  await Promise.all([consultar("equipes"), consultar("equipes")]);
  expect(fetch).toHaveBeenCalledTimes(1);
  invalidar("cursos/id");
  await consultar("equipes");
  expect(fetch).toHaveBeenCalledTimes(1);
  invalidar("equipes/id");
  await consultar("equipes");
  expect(fetch).toHaveBeenCalledTimes(2);
});
it("falhas permitem nova tentativa e cache é separado por conta", async () => {
  vi.mocked(fetch).mockRejectedValueOnce(Error("Sem rede"));
  await expect(consultar("usuarios/a")).rejects.toThrow();
  await consultar("usuarios/a");
  expect(fetch).toHaveBeenCalledTimes(2);
  conta.currentUser = { uid: "b", getIdToken: async () => "outro-token-demo" };
  await consultar("usuarios/a");
  expect(fetch).toHaveBeenCalledTimes(3);
});
it("resposta em trânsito de outra conta não retorna dados privados", async () => {
  let resolver!: (r: Response) => void;
  vi.mocked(fetch).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolver = resolve;
      }),
  );
  const pendente = consultar("votos/edicao/a");
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  conta.currentUser = { uid: "b", getIdToken: async () => "token-b" };
  limparCache();
  resolver(new Response(JSON.stringify({ privado: true })));
  await expect(pendente).rejects.toThrow("Sessão alterada");
});

it("logout e novo login do mesmo UID não aceita resposta da época anterior", async () => {
  let resolver!: (r: Response) => void;
  vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { resolver = resolve; }));
  const pendente = consultar("usuarios/a");
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  limparCache();
  resolver(new Response(JSON.stringify({ privado: true })));
  await expect(pendente).rejects.toThrow("Sessão alterada");
});
