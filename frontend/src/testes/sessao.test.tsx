import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { ProvedorSessao, useSessao } from "../autenticacao/Sessao";
import { onAuthStateChanged } from "firebase/auth";
import { useRegistro } from "../servicos/dados";
vi.mock("../configuracoes/firebase", () => ({ autenticacao: {} }));
vi.mock("../servicos/dados", () => ({ useRegistro: vi.fn() }));
vi.mock("firebase/auth", () => ({ onAuthStateChanged: vi.fn() }));
function Estado() {
  const sessao = useSessao();
  return (
    <p>
      {sessao.carregando
        ? "Carregando"
        : sessao.conta
          ? `${sessao.conta.uid} · ${sessao.usuario?.perfil}`
          : "Sem sessão"}
    </p>
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useRegistro).mockReturnValue({
    dados: { perfil: "professor", ativo: true },
    erro: "",
    carregando: false,
    atualizando: false,
    confirmado: true,
  });
});
afterEach(cleanup);
it("restaura conta pelo listener de Authentication ao montar", async () => {
  vi.mocked(onAuthStateChanged).mockImplementation((_auth, callback) => {
    if (typeof callback === "function")
      callback({ uid: "professor" } as Parameters<typeof callback>[0]);
    return vi.fn();
  });
  render(
    <ProvedorSessao>
      <Estado />
    </ProvedorSessao>,
  );
  await waitFor(() =>
    expect(screen.getByText("professor · professor")).toBeTruthy(),
  );
});
it("sem conta autenticada não consulta o perfil e encerra carregamento", async () => {
  vi.mocked(onAuthStateChanged).mockImplementation((_auth, callback) => {
    if (typeof callback === "function") callback(null);
    return vi.fn();
  });
  render(
    <ProvedorSessao>
      <Estado />
    </ProvedorSessao>,
  );
  await waitFor(() => expect(screen.getByText("Sem sessão")).toBeTruthy());
  expect(useRegistro).toHaveBeenCalledWith(null);
});
