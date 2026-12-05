import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ControleVotacao from "../administrativo/ControleVotacao";
import { useMostra } from "../organizacao/Mostra";
import { executar } from "../servicos/dados";
import { estadoVotacao } from "../contratos/mostra";
import { contagem, paraCampoLocal, paraInstante } from "../contratos/horario";
import { verificarAgendamento } from "../servicos/verificacao";
vi.mock("../organizacao/Mostra", () => ({ useMostra: vi.fn() }));
vi.mock("../servicos/dados", () => ({ executar: vi.fn(), mensagem: (e: Error) => e.message }));
vi.mock("../servicos/rest", () => ({ agoraServidor: () => Date.now() }));
const agora = Date.now();
const categoria = { id: "e_mecanica_tarde", eventoId: "e", cursoId: "mecanica", turnoId: "tarde", ativa: true, obrigatoria: true };
const equipe = { id: "x", eventoId: "e", categoriaId: categoria.id, predioId: "p", ativa: true, nomeProjeto: "X", descricao: "", fotoUrl: "", criadoEm: 1, atualizadoEm: 1 };
function mostra(votacao: Record<string, unknown>, extras: Record<string, unknown> = {}) {
  return { edicaoId: "e", categorias: [categoria], equipes: [equipe], cursos: [{ id: "mecanica", nome: "Mecânica", ativo: true }],
    turnos: [{ id: "tarde", nome: "Tarde", ativo: true }], predios: [{ id: "p", nome: "P", ativo: true }],
    configuracao: { associacoes: { p: { [categoria.id]: true } }, categoriasPorCursoTurno: { mecanica_tarde: categoria.id } },
    votacao: { regrasConfirmadas: true, ...votacao }, votacaoCarregando: false, votacaoDisponivel: true, organizacaoCarregando: false,
    configuracaoConfirmada: true, ...extras } as unknown as ReturnType<typeof useMostra>;
}
beforeEach(() => { vi.clearAllMocks(); vi.mocked(executar).mockResolvedValue({ data: { salvo: true } }); });
afterEach(cleanup);
it("situação efetiva pelo horário: agendada, aberta, pausada e encerrada (inclusive fim atingido durante pausa)", () => {
  const base = { regrasConfirmadas: true, inicioVotacao: agora + 1000, fimVotacao: agora + 5000 };
  expect(estadoVotacao({ ...base, situacao: "planejamento" }, agora)).toBe("planejamento");
  expect(estadoVotacao({ ...base, situacao: "aberto" }, agora)).toBe("agendada");
  expect(estadoVotacao({ ...base, situacao: "aberto" }, agora + 2000)).toBe("aberta");
  expect(estadoVotacao({ ...base, situacao: "aberto" }, agora + 6000)).toBe("encerrada");
  expect(estadoVotacao({ ...base, situacao: "pausado" }, agora + 2000)).toBe("pausada");
  expect(estadoVotacao({ ...base, situacao: "pausado" }, agora + 6000)).toBe("encerrada");
  expect(estadoVotacao({ ...base, situacao: "encerrado" }, agora + 2000)).toBe("encerrada");
});
it("horários usam America/Sao_Paulo independentemente do fuso do navegador", () => {
  expect(paraInstante("2026-10-20T19:30")).toBe(Date.UTC(2026, 9, 20, 22, 30));
  expect(paraCampoLocal(Date.UTC(2026, 9, 20, 22, 30))).toBe("2026-10-20T19:30");
  expect(paraInstante("inválido")).toBe(0);
  expect(contagem(90061000)).toBe("1 d 01 h 01 min 01 s");
});
it("verificação aponta categoria obrigatória sem projeto e associação ausente", () => {
  const dados = mostra({ situacao: "planejamento", inicioVotacao: 0, fimVotacao: 0 });
  const horarios = { inicioVotacao: agora + 1000, fimVotacao: agora + 9000 };
  expect(verificarAgendamento(dados, horarios, dados.votacao, agora).every((i) => i.aprovado)).toBe(true);
  const semAssociacao = { ...dados, configuracao: { ...dados.configuracao, associacoes: {} } };
  const falhas = verificarAgendamento(semAssociacao, horarios, dados.votacao, agora).filter((i) => !i.aprovado).map((i) => i.id);
  expect(falhas).toEqual(["equipes", "obrigatorias", "associacoes"]);
  const iniciada = { ...dados.votacao, situacao: "aberto" as const, inicioVotacao: agora - 1000, fimVotacao: agora + 9000 };
  expect(verificarAgendamento(dados, { inicioVotacao: agora + 1, fimVotacao: agora + 9000 }, iniciada, agora)[0].aprovado).toBe(false);
});
it("associação desativada de propósito não é pendência; equipes dela não contam como aptas", () => {
  const dados = mostra({ situacao: "planejamento", inicioVotacao: 0, fimVotacao: 0 },
    { equipes: [equipe, { ...equipe, id: "y", predioId: "q" }], predios: [{ id: "p", nome: "P", ativo: true }, { id: "q", nome: "Q", ativo: true }] });
  const desativada = { ...dados, configuracao: { ...dados.configuracao, associacoes: { p: { [categoria.id]: true }, q: { [categoria.id]: false } } } };
  const itens = verificarAgendamento(desativada, { inicioVotacao: agora + 1000, fimVotacao: agora + 9000 }, dados.votacao, agora);
  expect(itens.every((i) => i.aprovado)).toBe(true);
  expect(itens.find((i) => i.id === "equipes")?.detalhe).toContain("1 projetos");
  expect(itens.find((i) => i.id === "associacoes")?.detalhe).toContain("1 equipe está em associações desativadas");
});
it("verificações aprovadas: somente o indicador compacto, com detalhes recolhidos", () => {
  vi.mocked(useMostra).mockReturnValue(mostra({ situacao: "aberto", inicioVotacao: agora + 600000, fimVotacao: agora + 3600000 }));
  const { container } = render(<ControleVotacao />);
  expect(screen.getByText("Tudo pronto para a votação.")).toBeTruthy();
  expect(container.querySelectorAll(".verificacoes li")).toHaveLength(0);
  const detalhes = container.querySelector("details.detalhes-verificacoes") as HTMLDetailsElement;
  expect(detalhes.open).toBe(false);
  expect(detalhes.querySelector("summary")?.textContent).toBe("Ver detalhes das verificações");
  expect(detalhes.querySelectorAll("li")).toHaveLength(5);
});
it("pendências: somente os problemas aparecem, sem o indicador verde", () => {
  vi.mocked(useMostra).mockReturnValue(mostra({ situacao: "planejamento", inicioVotacao: 0, fimVotacao: 0 }, { equipes: [] }));
  const { container } = render(<ControleVotacao />);
  expect(screen.queryByText("Tudo pronto para a votação.")).toBeNull();
  const visiveis = [...container.querySelectorAll(".verificacoes li")].map((li) => li.textContent);
  expect(visiveis).toHaveLength(3);
  expect(visiveis.join(" ")).toContain("Horários válidos");
  expect(visiveis.join(" ")).toContain("Equipes cadastradas");
  expect(visiveis.join(" ")).toContain("Categorias obrigatórias com projetos");
});
it("votação aberta: contagem até o encerramento e pausa sem alterar horários", async () => {
  vi.mocked(useMostra).mockReturnValue(mostra({ situacao: "aberto", inicioVotacao: agora - 1000, fimVotacao: agora + 3600000 }));
  render(<ControleVotacao />);
  expect(screen.getAllByText("Aberta").length).toBeGreaterThan(0);
  expect(screen.getByText("Encerra em")).toBeTruthy();
  expect((screen.getByLabelText("Data e horário de início") as HTMLInputElement).readOnly).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Pausar votação" }));
  await waitFor(() => expect(executar).toHaveBeenCalledWith("administrar", { operacao: "alternarPausa" }));
});
it("pausada: o mesmo botão vira Retomar votação", async () => {
  vi.mocked(useMostra).mockReturnValue(mostra({ situacao: "pausado", inicioVotacao: agora - 1000, fimVotacao: agora + 3600000 }));
  render(<ControleVotacao />);
  expect(screen.queryByRole("button", { name: "Pausar votação" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retomar votação" }));
  await waitFor(() => expect(executar).toHaveBeenCalledWith("administrar", { operacao: "alternarPausa" }));
  expect(screen.getAllByRole("button").filter((b) => /votação$/.test(b.textContent || "")).map((b) => b.textContent?.trim())).toEqual(["Retomar votação", "Encerrar votação"]);
});
it("encerramento exige confirmação", async () => {
  vi.mocked(useMostra).mockReturnValue(mostra({ situacao: "aberto", inicioVotacao: agora + 60000, fimVotacao: agora + 3600000 }));
  render(<ControleVotacao />);
  expect(screen.getByText("Abre em")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Encerrar votação" }));
  expect(executar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(executar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Encerrar votação" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar encerramento" }));
  await waitFor(() => expect(executar).toHaveBeenCalledWith("administrar", { operacao: "encerrarVotacao" }));
});
it("encerrada: não pode ser retomada nem reagendada", () => {
  vi.mocked(useMostra).mockReturnValue(mostra({ situacao: "pausado", inicioVotacao: agora - 7200000, fimVotacao: agora - 1000 }));
  render(<ControleVotacao />);
  expect(screen.getAllByText("Encerrada").length).toBeGreaterThan(0);
  for (const nome of ["Pausar votação", "Encerrar votação", "Salvar horários"])
    expect((screen.getByRole("button", { name: nome }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByLabelText("Data e horário de encerramento") as HTMLInputElement).disabled).toBe(true);
});
it("salvar horários agenda com os instantes convertidos", async () => {
  vi.mocked(useMostra).mockReturnValue(mostra({ situacao: "planejamento", inicioVotacao: 0, fimVotacao: 0 }));
  render(<ControleVotacao />);
  fireEvent.change(screen.getByLabelText("Data e horário de início"), { target: { value: "2099-05-10T08:00" } });
  fireEvent.change(screen.getByLabelText("Data e horário de encerramento"), { target: { value: "2099-05-10T17:00" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar horários" }));
  await waitFor(() => expect(executar).toHaveBeenCalledWith("administrar", {
    operacao: "agendarVotacao", inicioVotacao: Date.UTC(2099, 4, 10, 11), fimVotacao: Date.UTC(2099, 4, 10, 20) }));
});
