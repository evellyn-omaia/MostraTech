import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  assinarRegistro,
  limparRegistros,
  obterRegistro,
} from "../servicos/registros";
import { consultar } from "../servicos/rest";
import { observar } from "../servicos/bancoTempoReal";
vi.mock("../servicos/rest", () => ({
  consultar: vi.fn(),
  expirarCache: vi.fn(),
  guardarCache: vi.fn(),
  limparCache: vi.fn(),
  eventoDados: "teste:dados",
}));
vi.mock("../servicos/bancoTempoReal", () => ({
  observar: vi.fn(() => vi.fn()),
}));
beforeEach(() => {
  vi.useFakeTimers();
  limparRegistros();
  vi.clearAllMocks();
  vi.mocked(consultar).mockResolvedValue({ nome: "Inicial" });
});
afterEach(() => {
  limparRegistros();
  vi.useRealTimers();
});
it("compartilha uma consulta e preserva o snapshot na navegação", async () => {
  const registro = obterRegistro("admin", "equipes", false);
  const sair = assinarRegistro(registro, vi.fn());
  const sairOutro = assinarRegistro(
    obterRegistro("admin", "equipes", false),
    vi.fn(),
  );
  await registro.pendente;
  expect(consultar).toHaveBeenCalledTimes(1);
  const snapshot = registro.estado;
  sair();
  sairOutro();
  await vi.advanceTimersByTimeAsync(60);
  const voltar = obterRegistro("admin", "equipes", false);
  expect(voltar.estado).toBe(snapshot);
  assinarRegistro(voltar, vi.fn())();
  expect(consultar).toHaveBeenCalledTimes(1);
});
it("StrictMode e dois consumidores não duplicam listeners; encerra o último", async () => {
  const r = obterRegistro("admin", "votos/edicao", true);
  const sair = assinarRegistro(r, vi.fn());
  sair();
  const sairNovo = assinarRegistro(r, vi.fn());
  await vi.dynamicImportSettled();
  expect(observar).toHaveBeenCalledTimes(1);
  const sairOutro = assinarRegistro(r, vi.fn());
  sairNovo();
  await vi.advanceTimersByTimeAsync(60);
  const encerrar = vi.mocked(observar).mock.results[0].value;
  expect(encerrar).not.toHaveBeenCalled();
  sairOutro();
  await vi.advanceTimersByTimeAsync(60);
  expect(encerrar).toHaveBeenCalledTimes(1);
});
it("invalida somente o caminho afetado e mantém dados durante atualização", async () => {
  const equipes = obterRegistro("admin", "equipes", false),
    cursos = obterRegistro("admin", "cursos", false);
  assinarRegistro(equipes, vi.fn());
  assinarRegistro(cursos, vi.fn());
  await Promise.all([equipes.pendente, cursos.pendente]);
  let resolver!: (v: unknown) => void;
  vi.mocked(consultar).mockImplementation(
    () =>
      new Promise((resolve) => {
        resolver = resolve;
      }),
  );
  window.dispatchEvent(
    new CustomEvent("teste:dados", { detail: "equipes/id" }),
  );
  expect(consultar).toHaveBeenCalledTimes(3);
  expect(equipes.estado.dados).toEqual({ nome: "Inicial" });
  expect(equipes.estado.atualizando).toBe(true);
  expect(cursos.estado.atualizando).toBe(false);
  resolver({ nome: "Atualizado" });
  await equipes.pendente;
  expect(equipes.estado.dados).toEqual({ nome: "Atualizado" });
});
it("limpa dados privados, encerra listener e ignora respostas da conta anterior", async () => {
  const antigo = obterRegistro("admin", "votos/edicao", true);
  assinarRegistro(antigo, vi.fn());
  await vi.dynamicImportSettled();
  const receber = vi.mocked(observar).mock.calls[0][1];
  receber({ privado: true });
  expect(antigo.estado.dados).toEqual({ privado: true });
  limparRegistros();
  receber({ privado: true });
  expect(antigo.estado.dados).toBeNull();
  expect(
    obterRegistro("visitante", "votos/edicao", false).estado.dados,
  ).toBeNull();
  expect(vi.mocked(observar).mock.results[0].value).toHaveBeenCalledTimes(1);
});
it("erro de atualização preserva dados e os marca como não confirmados", async () => {
  const r = obterRegistro("admin", "equipes", false);
  assinarRegistro(r, vi.fn());
  await r.pendente;
  vi.mocked(consultar).mockRejectedValueOnce(Error("Sem rede"));
  window.dispatchEvent(
    new CustomEvent("teste:dados", { detail: "equipes/id" }),
  );
  await r.pendente;
  expect(r.estado.dados).toEqual({ nome: "Inicial" });
  expect(r.estado.confirmado).toBe(false);
  expect(r.estado.erro).not.toBe("");
});
it("atualização concorrente não repõe resposta anterior sobre dados novos", async () => {
  let resolver!: (v: unknown) => void;
  vi.mocked(consultar).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolver = resolve;
      }),
  );
  const r = obterRegistro("admin", "equipes", false);
  assinarRegistro(r, vi.fn());
  const anterior = r.pendente;
  vi.mocked(consultar).mockResolvedValueOnce({ novo: true });
  window.dispatchEvent(
    new CustomEvent("teste:dados", { detail: "equipes/id" }),
  );
  await r.pendente;
  resolver({ antigo: true });
  await anterior;
  expect(r.estado.dados).toEqual({ novo: true });
});
