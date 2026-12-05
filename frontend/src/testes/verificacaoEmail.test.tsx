import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { sendEmailVerification } from "firebase/auth";
import VerificacaoEmail from "../votacao/VerificacaoEmail";
import { useSessao } from "../autenticacao/Sessao";
import { autenticacao } from "../configuracoes/firebase";
import { esperaReenvio, INTERVALO_REENVIO, registrarEnvio } from "../servicos/verificacaoEmail";
vi.mock("firebase/auth", () => ({ sendEmailVerification: vi.fn() }));
vi.mock("../autenticacao/Sessao", () => ({ useSessao: vi.fn() }));
vi.mock("../configuracoes/firebase", () => ({ autenticacao: { currentUser: null } }));
const conta = { uid: "u1", email: "pessoa@example.test", emailVerified: false };
function sessao(extra: Record<string, unknown> = {}) {
  const sincronizar = vi.fn().mockResolvedValue(null);
  vi.mocked(useSessao).mockReturnValue({ conta, usuario: { perfil: "publico" }, carregando: false, erro: "", verificado: false, sincronizar, ...extra } as unknown as ReturnType<typeof useSessao>);
  return sincronizar;
}
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear();
  (autenticacao as { currentUser: unknown }).currentUser = { ...conta };
  vi.mocked(sendEmailVerification).mockResolvedValue(undefined);
});
afterEach(cleanup);
it("conta verificada: somente o indicador verde, sem instruções nem botões", () => {
  sessao({ verificado: true });
  render(<VerificacaoEmail />);
  expect(screen.getByRole("status").textContent).toBe("E-mail verificado com sucesso.");
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByText("Confirme seu e-mail")).toBeNull();
});
it("docente confirmado: perfil de professor identificado", () => {
  sessao({ verificado: true, usuario: { perfil: "professor" } });
  render(<VerificacaoEmail />);
  expect(screen.getByRole("status").textContent).toBe("E-mail institucional confirmado. Perfil de professor identificado.");
});
it("conta não verificada: instruções, spam e os dois botões", () => {
  sessao();
  render(<VerificacaoEmail />);
  expect(screen.getByRole("heading", { name: "Confirme seu e-mail" })).toBeTruthy();
  expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "Acesse sua caixa de entrada.", "Localize o e-mail de confirmação.", "Clique no link de verificação.", "Retorne ao MostraTech."]);
  expect(screen.getByText(/caixa de spam/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Reenviar e-mail" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Já confirmei meu e-mail" })).toBeTruthy();
});
it("reenvio usa sendEmailVerification e respeita 60 segundos entre envios", async () => {
  sessao();
  render(<VerificacaoEmail />);
  fireEvent.click(screen.getByRole("button", { name: "Reenviar e-mail" }));
  await waitFor(() => expect(screen.getByText(/E-mail reenviado para pessoa@example.test/)).toBeTruthy());
  expect(sendEmailVerification).toHaveBeenCalledTimes(1);
  const botao = screen.getByRole("button", { name: /Reenviar e-mail \(\d+ s\)/ }) as HTMLButtonElement;
  expect(botao.disabled).toBe(true);
  fireEvent.click(botao);
  expect(sendEmailVerification).toHaveBeenCalledTimes(1);
});
it("intervalo vale também após recarregar a página e termina em 60 s", () => {
  registrarEnvio("u1", 1000);
  expect(esperaReenvio("u1", 1000 + 10_000)).toBe(INTERVALO_REENVIO - 10_000);
  expect(esperaReenvio("u1", 1000 + INTERVALO_REENVIO)).toBe(0);
  registrarEnvio("u1");
  sessao();
  render(<VerificacaoEmail />);
  expect((screen.getByRole("button", { name: /Reenviar e-mail \(\d+ s\)/ }) as HTMLButtonElement).disabled).toBe(true);
});
it("limite do Firebase: mensagem clara e intervalo iniciado", async () => {
  vi.mocked(sendEmailVerification).mockRejectedValue(Object.assign(Error("x"), { code: "auth/too-many-requests" }));
  sessao();
  render(<VerificacaoEmail />);
  fireEvent.click(screen.getByRole("button", { name: "Reenviar e-mail" }));
  await waitFor(() => expect(screen.getByText(/O Firebase limitou temporariamente os envios/)).toBeTruthy());
  expect(esperaReenvio("u1")).toBeGreaterThan(0);
});
it("já confirmei, ainda sem confirmação: sincroniza e explica o que falta", async () => {
  const sincronizar = sessao();
  render(<VerificacaoEmail />);
  fireEvent.click(screen.getByRole("button", { name: "Já confirmei meu e-mail" }));
  await waitFor(() => expect(screen.getByText(/Ainda não identificamos a confirmação de pessoa@example.test/)).toBeTruthy());
  expect(sincronizar).toHaveBeenCalledTimes(1);
});
it("já confirmei, confirmado: sincroniza sem pedir novo login nem mostrar erro", async () => {
  const sincronizar = sessao();
  sincronizar.mockImplementation(async () => { (autenticacao.currentUser as { emailVerified: boolean }).emailVerified = true; return null; });
  render(<VerificacaoEmail />);
  fireEvent.click(screen.getByRole("button", { name: "Já confirmei meu e-mail" }));
  await waitFor(() => expect(sincronizar).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByRole("button", { name: "Já confirmei meu e-mail" })).toBeTruthy());
  expect(screen.queryByText(/Ainda não identificamos/)).toBeNull();
});
