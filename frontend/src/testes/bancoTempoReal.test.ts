import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { goOffline, goOnline, onValue } from "firebase/database";
import { observar } from "../servicos/bancoTempoReal";
vi.mock("../configuracoes/firebase", () => ({ default: {}, emuladoresAtivos: false }));
vi.mock("firebase/database", () => ({ getDatabase: () => ({}), connectDatabaseEmulator: vi.fn(), goOffline: vi.fn(), goOnline: vi.fn(), ref: (_b: unknown, caminho: string) => caminho, onValue: vi.fn(() => vi.fn()) }));
beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); });
afterEach(() => vi.useRealTimers());
it("compartilha estado de conexão e só desconecta após encerrar o último listener", async () => {
  const a = observar("equipes", vi.fn(), vi.fn(), vi.fn());
  const b = observar("categorias", vi.fn(), vi.fn(), vi.fn());
  expect(goOnline).toHaveBeenCalledTimes(1);
  expect(onValue).toHaveBeenCalledTimes(3); // Dois dados e um .info local.
  a(); await vi.advanceTimersByTimeAsync(60); expect(goOffline).not.toHaveBeenCalled();
  b(); await vi.advanceTimersByTimeAsync(60); expect(goOffline).toHaveBeenCalledTimes(1);
  for (const chamada of vi.mocked(onValue).mock.results) expect(chamada.value).toHaveBeenCalledTimes(1);
});
it("propaga perda de conexão para não tratar resultados antigos como confirmados", async () => {
  const estado = vi.fn();
  const parar = observar("votos/edicao", vi.fn(), vi.fn(), estado);
  const callback = vi.mocked(onValue).mock.calls[0][1];
  callback({ val: () => true } as Parameters<typeof callback>[0]);
  callback({ val: () => false } as Parameters<typeof callback>[0]);
  expect(estado).toHaveBeenLastCalledWith(false);
  parar(); await vi.advanceTimersByTimeAsync(60);
});
