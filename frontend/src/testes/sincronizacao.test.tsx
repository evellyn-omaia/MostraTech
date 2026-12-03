import { StrictMode } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRegistro } from "../servicos/dados";
import { limparRegistros } from "../servicos/registros";
import { consultar } from "../servicos/rest";
vi.mock("../configuracoes/firebase", () => ({ autenticacao: { currentUser: { uid: "mesma-conta" } } }));
vi.mock("../servicos/rest", () => ({ consultar: vi.fn(), expirarCache: vi.fn(), guardarCache: vi.fn(), limparCache: vi.fn(), eventoDados: "teste:sincronizacao" }));
function Estado() {
  const r = useRegistro<{ nome: string }>("equipes");
  return <p>{r.carregando ? "Carregando" : r.dados?.nome || "Sem dados"}</p>;
}
afterEach(() => { cleanup(); limparRegistros(); vi.clearAllMocks(); });
it("StrictMode não retém um registro da época anterior quando a sessão é invalidada", async () => {
  vi.mocked(consultar).mockResolvedValueOnce({ nome: "Sessão anterior" });
  render(<StrictMode><Estado /></StrictMode>);
  await waitFor(() => expect(screen.getByText("Sessão anterior")).toBeTruthy());
  vi.mocked(consultar).mockResolvedValueOnce({ nome: "Nova sessão" });
  act(() => limparRegistros());
  await waitFor(() => expect(screen.getByText("Nova sessão")).toBeTruthy());
  expect(screen.queryByText("Sessão anterior")).toBeNull();
  expect(consultar).toHaveBeenCalledTimes(2);
});
