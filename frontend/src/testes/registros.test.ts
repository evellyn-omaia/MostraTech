import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  assinarRegistro,
  limparRegistros,
  obterRegistro,
  tentarNovamente,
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

it("primeira leitura REST carrega dados mesmo sem resposta do listener", async () => {
  const r = obterRegistro("admin", "equipes", true);
  assinarRegistro(r, vi.fn());
  await r.pendente;
  expect(r.estado).toMatchObject({ dados: { nome: "Inicial" }, recebido: true, carregando: false });
  await vi.dynamicImportSettled();
  expect(observar).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(10001);
  expect(r.estado).toMatchObject({ dados: { nome: "Inicial" }, carregando: false, atualizando: false, confirmado: false });
  expect(r.estado.erro).toContain("tempo real");
});
it("snapshot novo prevalece sobre REST inicial atrasado", async () => {
  let resolver!: (valor: unknown) => void;
  vi.mocked(consultar).mockImplementationOnce(() => new Promise(resolve => { resolver = resolve; }));
  const r = obterRegistro("admin", "equipes", true);
  assinarRegistro(r, vi.fn());
  const leitura = r.pendente;
  await vi.dynamicImportSettled();
  vi.mocked(observar).mock.calls[0][3](true);
  vi.mocked(observar).mock.calls[0][1]({ nome: "Snapshot mais recente" });
  resolver({ nome: "REST antigo" });
  await leitura;
  expect(r.estado.dados).toEqual({ nome: "Snapshot mais recente" });
  expect(r.estado.confirmado).toBe(true);
});
it("leitura vazia confirmada difere de consulta ainda não habilitada", async () => {
  vi.mocked(consultar).mockResolvedValueOnce(null);
  const r = obterRegistro("admin", "equipes", false);
  expect(r.estado.recebido).toBe(false);
  assinarRegistro(r, vi.fn()); await r.pendente;
  expect(r.estado).toMatchObject({ dados: null, recebido: true, confirmado: true });
  expect(obterRegistro("admin", null, true).estado.recebido).toBe(false);
});
it("falha de rede encerra carregamento e limita repetição a três tentativas espaçadas", async () => {
  vi.mocked(consultar).mockRejectedValue(Error("Sem rede"));
  const r = obterRegistro("admin", "equipes", false);
  assinarRegistro(r, vi.fn()); await r.pendente;
  expect(r.estado.carregando).toBe(false);
  await vi.advanceTimersByTimeAsync(60000);
  expect(consultar).toHaveBeenCalledTimes(4);
  expect(r.estado.erro).not.toBe("");
});
it("permissão recusada não gera repetição automática", async () => {
  vi.mocked(consultar).mockRejectedValue(Object.assign(Error("Recusado"), { code: "database/401" }));
  const r = obterRegistro("admin", "equipes", false);
  assinarRegistro(r, vi.fn()); await r.pendente;
  await vi.advanceTimersByTimeAsync(60000);
  expect(consultar).toHaveBeenCalledTimes(1);
});

it("nova tentativa substitui o listener, mantém dados e ignora callback cancelado", async () => {
  const r = obterRegistro("admin", "equipes", true);
  assinarRegistro(r, vi.fn()); await r.pendente; await vi.dynamicImportSettled();
  const callbackAntigo = vi.mocked(observar).mock.calls[0][1];
  const pararAntigo = vi.mocked(observar).mock.results[0].value;
  vi.mocked(consultar).mockResolvedValueOnce({ nome: "Dados novos" });
  tentarNovamente(); await r.pendente; await vi.dynamicImportSettled();
  callbackAntigo({ nome: "Resposta cancelada" });
  expect(pararAntigo).toHaveBeenCalledTimes(1);
  expect(observar).toHaveBeenCalledTimes(2);
  expect(r.estado.dados).toEqual({ nome: "Dados novos" });
});

it("leitura REST tardia não esconde uma falha já informada pelo listener", async () => {
  let resolver!: (valor: unknown) => void;
  vi.mocked(consultar).mockImplementationOnce(() => new Promise(resolve => { resolver = resolve; }));
  const r = obterRegistro("admin", "equipes", true);
  assinarRegistro(r, vi.fn()); const leitura = r.pendente;
  await vi.dynamicImportSettled();
  vi.mocked(observar).mock.calls[0][2]();
  resolver({ nome: "Última leitura válida" }); await leitura;
  expect(r.estado.dados).toEqual({ nome: "Última leitura válida" });
  expect(r.estado.erro).toContain("acompanhar");
  expect(r.estado.confirmado).toBe(false);
});
