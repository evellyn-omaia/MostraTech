import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useMostra } from "../organizacao/Mostra";
import { useSessao } from "../autenticacao/Sessao";
import { executar, useRegistro } from "../servicos/dados";
import FluxoVotacao from "../votacao/FluxoVotacao";
import Dashboard from "../administrativo/Dashboard";
import Administracao from "../administrativo/Administracao";
import Login from "../autenticacao/Login";
import ApagarVotacoes from "../administrativo/ApagarVotacoes";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { enderecoPublico } from "../administrativo/Cursos";
import Organizacao from "../administrativo/Cursos";
vi.mock("../organizacao/Mostra", () => ({ useMostra: vi.fn() }));
vi.mock("../autenticacao/Sessao", () => ({ useSessao: vi.fn() }));
vi.mock("../configuracoes/firebase", () => ({
  autenticacao: {},
  firebaseConfigurado: true,
}));
vi.mock("../servicos/dados", () => ({
  executar: vi.fn(),
  tentarNovamente: vi.fn(),
  useRegistro: vi.fn(),
  mensagem: () => "Não foi possível concluir.",
}));
vi.mock("firebase/auth", () => ({
  signOut: vi.fn().mockResolvedValue(undefined),
  signInWithEmailAndPassword: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
}));
const mostraVazia = () => ({
  organizacaoCarregando: false,
  equipesCarregando: false,
  equipesDisponiveis: true,
  votacaoCarregando: false,
  votacaoDisponivel: true,
  dadosDesatualizados: false,
  configuracaoConfirmada: true,
  edicaoId: "amostratec",
  predios: [
    { id: "mecatronica", nome: "Mecatrônica", ativo: true },
    { id: "automotiva", nome: "Automotiva", ativo: true },
  ],
  cursos: [{ id: "mecanica", nome: "Mecânica", ativo: true }],
  turnos: [
    { id: "tarde", nome: "Tarde", ativo: true, descricao: "" },
    { id: "noite", nome: "Noite", ativo: true, descricao: "" },
  ],
  categorias: [],
  equipes: [],
  configuracao: {},
  votacao: {
    situacao: "planejamento" as const,
    inicioVotacao: 0,
    fimVotacao: 0,
    regrasConfirmadas: false,
  },
  carregando: false,
  erro: "",
});
function mostraComProjetos() {
  const vazia = mostraVazia();
  return {
    ...vazia,
    categorias: [
      {
        id: "tarde",
        eventoId: "amostratec",
        cursoId: "mecanica",
        turnoId: "tarde",
        ativa: true,
        obrigatoria: false,
      },
      {
        id: "noite",
        eventoId: "amostratec",
        cursoId: "mecanica",
        turnoId: "noite",
        ativa: true,
        obrigatoria: false,
      },
    ],
    equipes: [
      {
        id: "alfa",
        eventoId: "amostratec",
        categoriaId: "tarde",
        predioId: "mecatronica",
        ativa: true,
        nomeProjeto: "SmartFlow",
        descricao: "Sistema automatizado para processos industriais.",
        fotoUrl: "https://example.com/projeto.jpg",
        criadoEm: 0,
        atualizadoEm: 0,
      },
      {
        id: "beta",
        eventoId: "amostratec",
        categoriaId: "tarde",
        predioId: "mecatronica",
        ativa: true,
        nomeProjeto: "Segundo projeto",
        descricao: "Descrição visível na lista.",
        fotoUrl: "",
        criadoEm: 0,
        atualizadoEm: 0,
      },
      {
        id: "gama",
        eventoId: "amostratec",
        categoriaId: "noite",
        predioId: "mecatronica",
        ativa: true,
        nomeProjeto: "Projeto da noite",
        descricao: "Projeto noturno",
        fotoUrl: "",
        criadoEm: 0,
        atualizadoEm: 0,
      },
    ],
    configuracao: {
      associacoes: { mecatronica: { tarde: true, noite: true } },
      categoriasPorCursoTurno: { mecanica_tarde: "tarde", mecanica_noite: "noite" },
    },
    votacao: {
      situacao: "aberto" as const,
      inicioVotacao: Date.now() - 1000,
      fimVotacao: Date.now() + 60000,
      regrasConfirmadas: true,
    },
  };
}
function mostrar(ui: React.ReactNode, rota = "/") {
  return render(<MemoryRouter initialEntries={[rota]}>{ui}</MemoryRouter>);
}
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.setItem("instrucoes:visitante:sessao", "sim");
  vi.mocked(useMostra).mockReturnValue(mostraVazia());
  vi.mocked(useSessao).mockReturnValue({
    conta: { uid: "visitante" } as ReturnType<typeof useSessao>["conta"],
    usuario: null,
    carregando: false,
    erro: "",
  });
  vi.mocked(useRegistro).mockReturnValue({
    dados: null,
    erro: "",
    carregando: false,
    atualizando: false,
    confirmado: true,
  });
  vi.mocked(executar).mockResolvedValue(
    {} as Awaited<ReturnType<typeof executar>>,
  );
});
afterEach(cleanup);
describe("Modelo compacto e fluxo público", () => {
  it("login sem banners promocionais, com identificação e campos acessíveis", () => {
    mostrar(<Login />);
    expect(screen.getByRole("heading", { name: "Bem-vindo(a)!" })).toBeTruthy();
    expect(screen.getByLabelText("E-mail")).toBeTruthy();
    expect(screen.getByLabelText("Senha")).toBeTruthy();
    expect(screen.queryByText(/Grandes ideias/)).toBeNull();
    expect(screen.getByRole("button", { name: "Entrar" })).toBeTruthy();
  });
  it("login inválido apresenta erro e permite nova tentativa", async () => {
    vi.mocked(signInWithEmailAndPassword).mockRejectedValueOnce(
      Error("inválido"),
    );
    mostrar(<Login />);
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "teste@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "senha123" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Entrar" }).closest("form")!,
    );
    await waitFor(() =>
      expect(screen.getByText("Não foi possível concluir.")).toBeTruthy(),
    );
    expect(signInWithEmailAndPassword).toHaveBeenCalledOnce();
  });
  it("oferece exatamente os dois prédios e navega ao clicar no card", () => {
    mostrar(<FluxoVotacao />, "/predios");
    expect(screen.getAllByRole("link")).toHaveLength(3);
    fireEvent.click(screen.getByRole("link", { name: /Mecatrônica/ }));
    expect(
      screen.getByRole("heading", { name: "Selecione o turno e o curso" }),
    ).toBeTruthy();
  });
  it("QR preserva prédio e elimina seleção manual", () => {
    mostrar(<FluxoVotacao />, "/?predio=automotiva");
    expect(
      screen.getByRole("heading", { name: "Selecione o turno e o curso" }),
    ).toBeTruthy();
    expect(screen.getByText("Automotiva")).toBeTruthy();
  });
  it("somente um turno fica expandido e cursos correspondem às associações", () => {
    vi.mocked(useMostra).mockReturnValue(mostraComProjetos());
    mostrar(<FluxoVotacao />, "/categorias?predio=mecatronica");
    const tarde = screen.getByRole("button", { name: "Tarde" }),
      noite = screen.getByRole("button", { name: "Noite" });
    expect(tarde.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(noite);
    expect(tarde.getAttribute("aria-expanded")).toBe("false");
    expect(noite.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByRole("link", { name: /Mecânica/ })).toHaveLength(1);
  });
  it("lista projetos com descrição, sem ranking, integrantes ou páginas extras", () => {
    vi.mocked(useMostra).mockReturnValue(mostraComProjetos());
    mostrar(<FluxoVotacao />, "/equipes?predio=mecatronica&categoria=tarde");
    expect(screen.getByText("SmartFlow")).toBeTruthy();
    expect(screen.getByText("Descrição visível na lista.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Votar neste projeto" })).toHaveLength(2);
    expect(screen.queryByText(/integrantes|Ranking/)).toBeNull();
    expect(
      screen.getByRole("img", { name: "SmartFlow" }).getAttribute("loading"),
    ).toBe("lazy");
  });
  it("categoria concluída não permite novo voto", () => {
    vi.mocked(useMostra).mockReturnValue(mostraComProjetos());
    vi.mocked(useRegistro).mockReturnValue({
      dados: { tarde: { equipeId: "alfa" } },
      erro: "",
      carregando: false,
      atualizando: false,
      confirmado: true,
    });
    mostrar(<FluxoVotacao />, "/equipes?predio=mecatronica&categoria=tarde");
    expect(
      (
        screen.getByRole("button", {
          name: "Voto confirmado",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(screen.getByText(/Você já votou nesta categoria/)).toBeTruthy();
  });
});
describe("Administração sem cadastro de eventos", () => {
  it("não envia abertura oficial sem confirmação das regras essenciais", async () => {
    mostrar(<Dashboard />);
    fireEvent.click(screen.getByText("Controle da votação"));
    const formulario = screen.getByRole("button", { name: "Salvar controle da votação" }).closest("form")!;
    fireEvent.change(formulario.querySelector('[name="situacao"]')!, { target: { value: "aberto" } });
    fireEvent.submit(formulario);
    await waitFor(() => expect(screen.getByText("Não foi possível concluir.")).toBeTruthy());
    expect(executar).not.toHaveBeenCalled();
  });
  it("Organização apresenta tabelas por prédio, turnos ordenados e preserva associações", () => {
    const mostra = mostraComProjetos();
    mostra.votacao.situacao = "planejamento" as typeof mostra.votacao.situacao;
    vi.mocked(useMostra).mockReturnValue(mostra);
    mostrar(<Organizacao />);
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(
      screen.getAllByRole("columnheader").map((x) => x.textContent),
    ).toEqual(["Curso", "Tarde", "Noite", "Curso", "Tarde", "Noite"]);
    const marcada = screen.getByRole("checkbox", {
      name: "Mecatrônica · Mecânica · Tarde",
    }) as HTMLInputElement;
    expect(marcada.checked).toBe(true);
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Automotiva · Mecânica · Noite" }),
    );
    expect(executar).toHaveBeenCalledWith("administrar", {
      operacao: "associarCurso",
      cursoId: "mecanica",
      turnoId: "noite",
      predioId: "automotiva",
      associado: true,
    });
  });
  it("QR Codes ficam somente na janela, que pode ser fechada", async () => {
    mostrar(<Organizacao />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "QR Codes dos prédios" }),
    );
    expect(
      screen.getByRole("dialog", { name: "QR Codes dos prédios" }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(screen.getAllByAltText(/QR Code/)).toHaveLength(2),
    );
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("Dashboard mostra controle e carregamento regional sem bloquear a navegação", () => {
    vi.mocked(useRegistro).mockReturnValue({
      dados: null,
      erro: "",
      carregando: true,
      atualizando: true,
      confirmado: false,
    });
    mostrar(<Administracao />, "/admin");
    expect(
      screen.getByRole("heading", { name: "Dashboard" }),
    ).toBeTruthy();
    expect(screen.getByText("Controle da votação")).toBeTruthy();
    expect(screen.getByText("Carregando resultados…")).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Organização" }));
    expect(screen.getByRole("heading", { name: "Organização" })).toBeTruthy();
  });
  it("dashboard mostra três zeros e continua navegável com banco vazio", () => {
    mostrar(<Dashboard />);
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeTruthy();
    expect(screen.getAllByText("0")).toHaveLength(3);
    expect(screen.queryByText(/Nenhum evento/)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Exportar resultados" }),
    ).toBeTruthy();
  });
  it("existem somente Dashboard, Equipes e Cursos na navegação principal", () => {
    mostrar(<Administracao />, "/admin");
    const navegacao = screen.getByRole("navigation", { name: "Administração" });
    expect(navegacao.querySelectorAll("a")).toHaveLength(3);
    fireEvent.click(screen.getByRole("link", { name: "Equipes" }));
    expect(screen.getByText("Nenhuma equipe cadastrada.")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Adicionar equipe" }),
    ).toBeTruthy();
  });
  it("não altera classificação oficial quando filtra o prédio", () => {
    const mostra = mostraComProjetos();
    mostra.equipes[1].predioId = "automotiva";
    vi.mocked(useMostra).mockReturnValue(mostra);
    vi.mocked(useRegistro).mockReturnValue({
      dados: {
        pessoa1: { tarde: { equipeId: "alfa", perfilVotante: "publico" } },
        pessoa2: { tarde: { equipeId: "beta", perfilVotante: "publico" } },
        pessoa3: { tarde: { equipeId: "beta", perfilVotante: "publico" } },
      },
      erro: "",
      carregando: false,
      atualizando: false,
      confirmado: true,
    });
    mostrar(<Dashboard />);
    fireEvent.change(screen.getByLabelText("Filtrar por prédio"), {
      target: { value: "mecatronica" },
    });
    expect(screen.getByText("2º SmartFlow")).toBeTruthy();
    expect(screen.getByText("(33.3%)")).toBeTruthy();
  });
});
it("QR usa apenas URL pública HTTPS e não gera endereço localhost", () => {
  expect(enderecoPublico("http://localhost:5173", "mecatronica")).toBe("");
  expect(enderecoPublico("https://127.0.0.1", "automotiva")).toBe("");
  expect(
    enderecoPublico("https://mostra.example.com/teste", "mecatronica"),
  ).toBe("https://mostra.example.com/?predio=mecatronica");
});
it("QR não perde prédio enquanto a organização carrega", () => {
  const mostra = mostraVazia();
  vi.mocked(useMostra).mockReturnValue({
    ...mostra,
    predios: [],
    carregando: true,
  });
  const tela = mostrar(<FluxoVotacao />, "/?predio=automotiva");
  expect(screen.queryByRole("heading")).toBeNull();
  vi.mocked(useMostra).mockReturnValue(mostra);
  tela.rerender(
    <MemoryRouter initialEntries={["/?predio=automotiva"]}>
      <FluxoVotacao />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole("heading", { name: "Selecione o turno e o curso" }),
  ).toBeTruthy();
  expect(screen.getByText("Automotiva")).toBeTruthy();
});
it("confirmação de voto aguarda resposta do servidor antes de mostrar sucesso", async () => {
  vi.mocked(useMostra).mockReturnValue(mostraComProjetos());
  let concluir: () => void = () => {};
  vi.mocked(executar).mockImplementation(
    () =>
      new Promise((resolve) => {
        concluir = () => resolve({} as Awaited<ReturnType<typeof executar>>);
      }),
  );
  mostrar(<FluxoVotacao />, "/equipes?predio=mecatronica&categoria=tarde");
  fireEvent.click(screen.getAllByRole("button", { name: "Votar neste projeto" })[0]);
  expect(screen.getByRole("dialog", { name: "Confirmar voto" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar voto" }));
  expect(
    (screen.getByRole("button", { name: "Registrando voto..." }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  expect(screen.queryByText(/Voto registrado com sucesso/)).toBeNull();
  concluir();
  await waitFor(() =>
    expect(screen.getByText(/Voto registrado com sucesso/)).toBeTruthy(),
  );
  expect(executar).toHaveBeenCalledWith("registrarVoto", {
    categoriaId: "tarde",
    equipeId: "alfa",
  });
});
it("cancelar confirmação não envia voto", () => {
  vi.mocked(useMostra).mockReturnValue(mostraComProjetos());
  mostrar(<FluxoVotacao />, "/equipes?predio=mecatronica&categoria=tarde");
  fireEvent.click(screen.getAllByRole("button", { name: "Votar neste projeto" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(executar).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
});
it("cadastro usa curso e turno e resolve a categoria internamente", async () => {
  vi.mocked(useMostra).mockReturnValue(mostraComProjetos());
  mostrar(<Administracao />, "/admin/equipes");
  fireEvent.click(screen.getByRole("button", { name: "Adicionar equipe" }));
  fireEvent.change(screen.getByLabelText("Nome do projeto"), {
    target: { value: "Novo projeto" },
  });
  fireEvent.change(screen.getByLabelText("Breve descrição"), {
    target: { value: "Descrição do novo projeto" },
  });
  fireEvent.change(screen.getByLabelText("Curso"), {
    target: { value: "mecanica" },
  });
  fireEvent.change(screen.getByLabelText("Turno"), {
    target: { value: "tarde" },
  });
  expect(screen.queryByLabelText("Categoria")).toBeNull();
  fireEvent.submit(
    screen.getByRole("button", { name: "Salvar equipe" }).closest("form")!,
  );
  await waitFor(() =>
    expect(executar).toHaveBeenCalledWith(
      "administrar",
      expect.objectContaining({
        operacao: "salvarEquipe",
        registro: expect.objectContaining({
          categoriaId: "tarde",
          predioId: "mecatronica",
          nomeProjeto: "Novo projeto",
          ativa: true,
        }),
      }),
    ),
  );
});

it("dashboard não apresenta padrões como dados reais enquanto a edição está sendo consultada", () => {
  vi.mocked(useMostra).mockReturnValue({ ...mostraVazia(), votacaoCarregando: true, votacaoDisponivel: false, equipesCarregando: true, equipesDisponiveis: false });
  vi.mocked(useRegistro).mockReturnValue({ dados: null, recebido: false, carregando: false, atualizando: false, confirmado: false, erro: "" });
  const tela = mostrar(<Dashboard />);
  expect([...tela.container.querySelectorAll(".indicadores strong")].map(e => e.textContent)).toEqual(["…", "…", "…"]);
  expect(screen.getByText("Carregando controle da votação…")).toBeTruthy();
  expect(screen.queryByText("Em preparação")).toBeNull();
  expect(screen.queryByText("Não definido")).toBeNull();
  expect(screen.queryByText("Aguardando votação")).toBeNull();
});
it("dashboard encerra carregamento quando os dados nunca chegaram e houve falha", () => {
  vi.mocked(useMostra).mockReturnValue({ ...mostraVazia(), votacaoDisponivel: false, equipesDisponiveis: false, erro: "Sem conexão" });
  vi.mocked(useRegistro).mockReturnValue({ dados: null, recebido: false, carregando: false, atualizando: false, confirmado: false, erro: "Sem conexão" });
  const tela = mostrar(<Dashboard />);
  expect([...tela.container.querySelectorAll(".indicadores strong")].map(e => e.textContent)).toEqual(["—", "—", "—"]);
  expect(screen.queryByText("Carregando resultados…")).toBeNull();
  expect(screen.getByText("Controle da votação indisponível. Tente novamente.")).toBeTruthy();
});

describe("Instruções e detalhes", () => {
  it("volta dos prédios às instruções sem sair ou perder o prédio do QR", () => {
    mostrar(<FluxoVotacao />, "/predios?predio=automotiva");
    fireEvent.click(screen.getByRole("link", { name: "Voltar" }));
    expect(screen.getByRole("heading", { name: "Como funciona a votação?" })).toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Começar votação/ }));
    expect(screen.getByText("Automotiva")).toBeTruthy();
  });
  it("encerra a sessão somente ao voltar das instruções para o login", () => {
    mostrar(<FluxoVotacao />, "/instrucoes");
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(signOut).toHaveBeenCalledOnce();
    expect(executar).not.toHaveBeenCalled();
  });
  it("retorna dos projetos à categoria noturna preservando o accordion", () => {
    vi.mocked(useMostra).mockReturnValue(mostraComProjetos());
    mostrar(<FluxoVotacao />, "/equipes?predio=mecatronica&categoria=noite");
    fireEvent.click(screen.getByRole("link", { name: "Voltar" }));
    expect(screen.getByRole("button", { name: "Noite" }).getAttribute("aria-expanded")).toBe("true");
    expect(signOut).not.toHaveBeenCalled();
  });
  it("orienta cada novo login e preserva o prédio do QR", () => {
    sessionStorage.clear();
    mostrar(<FluxoVotacao />, "/?predio=automotiva");
    expect(screen.getByRole("heading", { name: "Como funciona a votação?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Começar votação/ }));
    expect(screen.getByRole("heading", { name: "Selecione o turno e o curso" })).toBeTruthy();
    expect(screen.getByText("Automotiva")).toBeTruthy();
  });
  it("abre detalhes sem registrar voto e restaura a rolagem ao fechar", () => {
    vi.mocked(useMostra).mockReturnValue(mostraComProjetos());
    mostrar(<FluxoVotacao />, "/equipes?predio=mecatronica&categoria=tarde");
    fireEvent.click(screen.getAllByRole("button", { name: /Ver detalhes do projeto/ })[0]);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(document.body.style.overflow).toBe("hidden");
    expect(executar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });
});

describe("Limpeza de votações", () => {
  it("bloqueia a limpeza enquanto a votação está aberta", () => {
    vi.mocked(useMostra).mockReturnValue(mostraComProjetos());
    mostrar(<ApagarVotacoes />);
    expect((screen.getByRole("button", { name: "Apagar votações e resultados" }) as HTMLButtonElement).disabled).toBe(true);
    expect(executar).not.toHaveBeenCalled();
  });
  it("exige duas verificações antes de apagar e preserva o escopo escolhido", async () => {
    const m = mostraComProjetos();
    vi.mocked(useMostra).mockReturnValue({ ...m, votacao: { ...m.votacao, situacao: "pausado" } });
    mostrar(<ApagarVotacoes />);
    fireEvent.click(screen.getByRole("button", { name: "Apagar votações e resultados" }));
    expect(screen.getByRole("dialog", { name: "1 de 2 — Revisar limpeza" })).toBeTruthy();
    const continuar = screen.getByRole("button", { name: "Continuar para segunda verificação" });
    expect((continuar as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Votações a apagar"), { target: { value: "todas" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(continuar);
    expect(screen.getByRole("dialog", { name: "2 de 2 — Confirmar exclusão" })).toBeTruthy();
    const apagar = screen.getByRole("button", { name: "Apagar definitivamente" });
    expect((apagar as HTMLButtonElement).disabled).toBe(true);
    expect(executar).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Digite APAGAR VOTACOES para confirmar"), { target: { value: "APAGAR VOTACOES" } });
    fireEvent.click(apagar);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(executar).toHaveBeenCalledWith("administrar", { operacao: "apagarVotacoes", escopo: "todas", confirmacao: "APAGAR VOTACOES", edicaoId: "amostratec" });
    expect(screen.getByText(/Votações e resultados apagados/)).toBeTruthy();
  });
  it("cancelar na primeira verificação não apaga nada", () => {
    const m = mostraComProjetos();
    vi.mocked(useMostra).mockReturnValue({ ...m, votacao: { ...m.votacao, situacao: "encerrado" } });
    mostrar(<ApagarVotacoes />);
    fireEvent.click(screen.getByRole("button", { name: "Apagar votações e resultados" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(executar).not.toHaveBeenCalled();
  });
});

it("atualiza progresso com dados confirmados e mantém a escolha após retornar", () => {
  vi.mocked(useMostra).mockReturnValue(mostraComProjetos());
  const tela = mostrar(<FluxoVotacao />, "/predios");
  expect(screen.getByText("0 de 2 votos registrados")).toBeTruthy();
  vi.mocked(useRegistro).mockReturnValue({ dados: { tarde: { equipeId: "smart" } }, erro: "", carregando: false, atualizando: false, confirmado: true });
  tela.rerender(<MemoryRouter initialEntries={["/predios"]}><FluxoVotacao /></MemoryRouter>);
  expect(screen.getByText("1 de 2 votos registrados")).toBeTruthy();
  expect(screen.getByText("Falta 1 voto para concluir.")).toBeTruthy();
});
