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
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { enderecoPublico } from "../administrativo/enderecoPublico";
import Organizacao from "../administrativo/Cursos";
import Equipes from '../administrativo/Equipes';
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
  sendEmailVerification: vi.fn(),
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
  vi.stubEnv("VITE_PUBLIC_APP_URL", "https://mostra.example.com");
  sessionStorage.setItem("instrucoes:visitante:sessao", "sim");
  vi.mocked(useMostra).mockReturnValue(mostraVazia());
  vi.mocked(useSessao).mockReturnValue({
    conta: { uid: "visitante", email: "visitante@example.test", emailVerified: true } as ReturnType<typeof useSessao>["conta"],
    verificado: true,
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
it('equipes ativas são padrão; filtro exibe arquivadas',()=>{
  const mostra=mostraComProjetos();mostra.equipes[1].ativa=false;vi.mocked(useMostra).mockReturnValue(mostra);
  mostrar(<Equipes />);expect(screen.queryByText('Segundo projeto')).toBeNull();
  fireEvent.change(screen.getByLabelText('Filtrar situação das equipes'),{target:{value:'arquivadas'}});
  expect(screen.getByText('Segundo projeto')).toBeTruthy();expect(screen.queryByText('SmartFlow')).toBeNull();
});
it('exclusão pede confirmação e bloqueia equipe com votos',()=>{
  const mostra=mostraComProjetos();mostra.votacao.situacao='pausado' as typeof mostra.votacao.situacao;
  vi.mocked(useMostra).mockReturnValue(mostra);vi.mocked(useRegistro).mockReturnValue({dados:{eleitor:{tarde:{equipeId:'alfa'}}},carregando:false,erro:'',atualizando:false,confirmado:true});
  mostrar(<Equipes />);fireEvent.click(screen.getAllByRole('button',{name:'Excluir equipe'})[0]);
  expect(screen.getByRole('dialog').textContent).toContain('SmartFlow');expect(screen.getByText(/A edição já possui votos/)).toBeTruthy();
  expect((screen.getByRole('button',{name:'Confirmar exclusão'}) as HTMLButtonElement).disabled).toBe(true);expect(executar).not.toHaveBeenCalled();
});
it('votação aberta impede arquivamento na confirmação',()=>{
  vi.mocked(useMostra).mockReturnValue(mostraComProjetos());mostrar(<Equipes />);
  fireEvent.click(screen.getAllByRole('button',{name:'Arquivar equipe'})[0]);
  expect(screen.getByText('Pause ou encerre a votação antes de excluir ou arquivar uma equipe.')).toBeTruthy();
  expect((screen.getByRole('button',{name:'Confirmar arquivamento'}) as HTMLButtonElement).disabled).toBe(true);
});
it('modalidade docente recalcula classificação e reage a novos votos em tempo real',()=>{
  vi.mocked(useMostra).mockReturnValue(mostraComProjetos());
  const dados={p1:{tarde:{equipeId:'alfa',perfilVotante:'publico'}},p2:{tarde:{equipeId:'alfa',perfilVotante:'publico'}},d1:{tarde:{equipeId:'beta',perfilVotante:'professor'}}};
  vi.mocked(useRegistro).mockReturnValue({dados,erro:'',carregando:false,atualizando:false,confirmado:true});
  const tela=mostrar(<Dashboard/>);
  expect(screen.getByLabelText('Resultado de SmartFlow').textContent).toContain('1º');
  fireEvent.change(screen.getByLabelText('Modalidade de classificação'),{target:{value:'professor'}});
  expect(screen.getByLabelText('Resultado de Segundo projeto').textContent).toContain('1º');
  expect(screen.getByLabelText('Resultado de Segundo projeto').textContent).toContain('100.0%');
  vi.mocked(useRegistro).mockReturnValue({dados:{...dados,d2:{tarde:{equipeId:'alfa',perfilVotante:'professor'}},d3:{tarde:{equipeId:'alfa',perfilVotante:'professor'}}},erro:'',carregando:false,atualizando:false,confirmado:true});
  tela.rerender(<MemoryRouter><Dashboard/></MemoryRouter>);
  expect(screen.getByLabelText('Resultado de SmartFlow').textContent).toContain('1º');
  expect(screen.getByLabelText('Resultado de SmartFlow').textContent).toContain('66.7%');
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });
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
  it("não agenda sem verificações aprovadas; só há dois botões operacionais e nenhum seletor de situação", async () => {
    mostrar(<Dashboard />);
    expect(document.querySelector('[name="situacao"]')).toBeNull();
    expect(screen.queryByRole("button", { name: /Iniciar/ })).toBeNull();
    expect((screen.getByRole("button", { name: "Pausar votação" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Encerrar votação" }) as HTMLButtonElement).disabled).toBe(true);
    const formulario = screen.getByRole("button", { name: "Salvar horários" }).closest("form")!;
    fireEvent.change(screen.getByLabelText("Data e horário de início"), { target: { value: "2099-01-01T08:00" } });
    fireEvent.change(screen.getByLabelText("Data e horário de encerramento"), { target: { value: "2099-01-01T12:00" } });
    expect(screen.getByText(/Cadastre ao menos uma equipe ativa/)).toBeTruthy();
    fireEvent.submit(formulario);
    await waitFor(() => expect(screen.getByText("Resolva as verificações pendentes antes de salvar os horários.")).toBeTruthy());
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
  it.each(["planejamento", "aberto", "pausado", "encerrado"] as const)(
    "Organização mantém associações editáveis com a votação %s e confirma a desativação com equipes",
    async (situacao) => {
      const mostra = mostraComProjetos();
      mostra.votacao.situacao = situacao as typeof mostra.votacao.situacao;
      vi.mocked(useMostra).mockReturnValue(mostra);
      vi.mocked(executar).mockResolvedValue({ data: { salvo: true } });
      mostrar(<Organizacao />);
      expect(screen.getByText(/preservam os votos já\s+registrados/)).toBeTruthy();
      const caixas = screen.getAllByRole("checkbox") as HTMLInputElement[];
      expect(caixas.every((c) => !c.disabled)).toBe(true);
      fireEvent.click(screen.getByRole("checkbox", { name: "Mecatrônica · Mecânica · Tarde" }));
      // Há equipes nessa associação: nada é gravado antes da confirmação.
      expect(executar).not.toHaveBeenCalled();
      const janela = screen.getByRole("dialog", { name: "Desativar associação" });
      expect(janela.textContent).toContain("2 equipes cadastradas");
      expect(janela.textContent).toContain("Nenhuma equipe, fotografia ou voto será excluído");
      fireEvent.click(screen.getByRole("button", { name: "Desativar associação" }));
      expect(executar).toHaveBeenCalledWith("administrar", {
        operacao: "associarCurso", cursoId: "mecanica", turnoId: "tarde", predioId: "mecatronica", associado: false,
      });
      await waitFor(() => expect(screen.getByText(/Associação desativada/)).toBeTruthy());
    },
  );
  it("Organização apresenta falha específica ao alterar associação", async () => {
    const mostra = mostraComProjetos();
    vi.mocked(useMostra).mockReturnValue(mostra);
    vi.mocked(executar).mockRejectedValue(Error("O banco recusou a alteração da associação."));
    mostrar(<Organizacao />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Automotiva · Mecânica · Noite" }));
    await waitFor(() => expect(screen.getByText(/Não foi possível ativar a associação/)).toBeTruthy());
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
    expect(screen.getByRole("heading", { name: "Controle de votação" })).toBeTruthy();
    expect(screen.getByText("Carregando resultados…")).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Organização" }));
    expect(screen.getByRole("heading", { name: "Organização" })).toBeTruthy();
  });
  it("dashboard mostra três zeros e continua navegável com banco vazio", () => {
    mostrar(<Dashboard />);
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeTruthy();
    expect(screen.getAllByText("0")).toHaveLength(7);
    expect(screen.queryByText(/Nenhum evento/)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Exportar resultados" }),
    ).toBeTruthy();
  });
  it("exportação: menu com três formatos e escolha entre todos e filtrados", async () => {
    const criar = vi.fn(() => "blob:teste");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: criar, revokeObjectURL: vi.fn() }));
    const clique = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    mostrar(<Dashboard />);
    const botao = screen.getByRole("button", { name: "Exportar resultados" });
    expect(botao.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(botao);
    expect(botao.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByRole("button").map((b) => b.textContent?.trim()).filter((t) => t?.startsWith("Exportar ") && t !== "Exportar resultados"))
      .toEqual(["Exportar Excel (.xlsx)", "Exportar PDF (.pdf)", "Exportar CSV (.csv)"]);
    expect((screen.getByRole("radio", { name: "Exportar todos os resultados" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Exportar somente os resultados filtrados" }));
    fireEvent.click(screen.getByRole("button", { name: "Exportar CSV (.csv)" }));
    await waitFor(() => expect(clique).toHaveBeenCalled());
    expect((clique.mock.contexts[0] as HTMLAnchorElement).download).toBe("amostratec-resultados-filtrados.csv");
    expect(screen.queryByRole("group", { name: "Opções de exportação" })).toBeNull();
    clique.mockRestore();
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
  expect(enderecoPublico("", "automotiva")).toBe("");
  expect(enderecoPublico("https://mostra-git-develop-equipe.vercel.app", "automotiva")).toBe("");
  expect(enderecoPublico("https://mostra.example.com", "inexistente")).toBe("");
  expect(enderecoPublico("https://usuario:senha@mostra.example.com", "automotiva")).toBe("");
  expect(enderecoPublico("http://localhost:5173", "mecatronica")).toBe("");
  expect(enderecoPublico("https://127.0.0.1", "automotiva")).toBe("");
  expect(
    enderecoPublico("https://mostra.example.com/teste", "mecatronica"),
  ).toBe("https://mostra.example.com/?predio=mecatronica");
});
it("não gera QR Codes sem endereço definitivo configurado", async () => {
  vi.stubEnv("VITE_PUBLIC_APP_URL", "");
  mostrar(<Organizacao />);
  fireEvent.click(screen.getByRole("button", { name: "QR Codes dos prédios" }));
  await waitFor(() => expect(screen.getAllByText(/Configure VITE_PUBLIC_APP_URL/)).toHaveLength(2));
  expect(screen.queryAllByAltText(/QR Code/)).toHaveLength(0);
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
  expect([...tela.container.querySelectorAll(".indicadores strong")].map(e => e.textContent)).toEqual(Array(7).fill('…'));
  expect(screen.getByText("Carregando controle de votação…")).toBeTruthy();
  expect(screen.queryByText("Não agendada")).toBeNull();
  expect(screen.queryByText("Não definido")).toBeNull();
  expect(screen.queryByText("Aguardando votação")).toBeNull();
});
it("dashboard encerra carregamento quando os dados nunca chegaram e houve falha", () => {
  vi.mocked(useMostra).mockReturnValue({ ...mostraVazia(), votacaoDisponivel: false, equipesDisponiveis: false, erro: "Sem conexão" });
  vi.mocked(useRegistro).mockReturnValue({ dados: null, recebido: false, carregando: false, atualizando: false, confirmado: false, erro: "Sem conexão" });
  const tela = mostrar(<Dashboard />);
  expect([...tela.container.querySelectorAll(".indicadores strong")].map(e => e.textContent)).toEqual(Array(7).fill('—'));
  expect(screen.queryByText("Carregando resultados…")).toBeNull();
  expect(screen.getByText("Controle de votação indisponível. Tente novamente.")).toBeTruthy();
});

describe("Instruções e detalhes", () => {
  it("e-mail não confirmado: fica nas instruções com a verificação e a votação bloqueada até confirmar", () => {
    sessionStorage.clear();
    vi.mocked(useMostra).mockReturnValue(mostraComProjetos());
    const naoVerificada = { conta: { uid: "visitante", email: "visitante@example.test", emailVerified: false } as ReturnType<typeof useSessao>["conta"],
      usuario: null, carregando: false, erro: "", verificado: false, sincronizar: vi.fn() };
    vi.mocked(useSessao).mockReturnValue(naoVerificada);
    const tela = mostrar(<FluxoVotacao />, "/equipes?predio=mecatronica&categoria=tarde");
    expect(screen.getByRole("heading", { name: "Como funciona a votação?" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Confirme seu e-mail" })).toBeTruthy();
    expect((screen.getByRole("button", { name: /Começar votação/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Votar neste projeto" })).toBeNull();
    // Confirmado pela sessão (sem novo login): botão liberado e só o indicador verde.
    vi.mocked(useSessao).mockReturnValue({ ...naoVerificada, verificado: true });
    tela.rerender(<MemoryRouter initialEntries={["/instrucoes"]}><FluxoVotacao /></MemoryRouter>);
    expect(screen.getByText("E-mail verificado com sucesso.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Confirme seu e-mail" })).toBeNull();
    expect((screen.getByRole("button", { name: /Começar votação/ }) as HTMLButtonElement).disabled).toBe(false);
  });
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

it("atualiza progresso com dados confirmados e mantém a escolha após retornar", () => {
  vi.mocked(useMostra).mockReturnValue(mostraComProjetos());
  const tela = mostrar(<FluxoVotacao />, "/predios");
  expect(screen.getByText("0 de 2 votos registrados")).toBeTruthy();
  vi.mocked(useRegistro).mockReturnValue({ dados: { tarde: { equipeId: "smart" } }, erro: "", carregando: false, atualizando: false, confirmado: true });
  tela.rerender(<MemoryRouter initialEntries={["/predios"]}><FluxoVotacao /></MemoryRouter>);
  expect(screen.getByText("1 de 2 votos registrados")).toBeTruthy();
  expect(screen.getByText("Falta 1 voto para concluir.")).toBeTruthy();
});
