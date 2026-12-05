import { beforeEach, expect, it, vi } from "vitest";
import { executar } from "../servicos/operacoes";
import { atualizarRaiz, existe, invalidar, requisitar } from "../servicos/rest";
vi.mock("../configuracoes/firebase", () => ({
  autenticacao: { currentUser: { uid: "pessoa", email: "pessoa@example.test", emailVerified: true } },
}));
vi.mock("../servicos/rest", () => ({
  requisitar: vi.fn(),
  consultar: (...args: unknown[]) =>
    (requisitar as (...args: unknown[]) => unknown)(...args),
  invalidar: vi.fn(),
  atualizarRaiz: vi.fn(),
  existe: vi.fn(),
  horarioServidor: { ".sv": "timestamp" },
  agoraServidor: () => Date.now(),
}));
beforeEach(() => {
  vi.clearAllMocks();
});
function preparar({
  existente = null,
  falha = false,
  recuperado = null,
}: { existente?: unknown; falha?: boolean; recuperado?: unknown } = {}) {
  let consultas = 0;
  vi.mocked(requisitar).mockImplementation(async (caminho, metodo) => {
    if (caminho === "configuracoes/mostra") return { edicaoId: "amostratec" };
    if (caminho === "eventos") return null;
    if (caminho.startsWith("votos/")) {
      if (metodo === "PUT") {
        if (falha) throw Error("Conexão interrompida após o envio.");
        return {};
      }
      return ++consultas === 1 ? existente : recuperado;
    }
    if (caminho === "configuracoes/amostratec") return {
      votacao: { situacao: "aberto", regrasConfirmadas: true, inicioVotacao: Date.now()-60000, fimVotacao: Date.now()+60000 },
      associacoes: { mecatronica: { categoria: true } },
      categoriasPorCursoTurno: { mecanica_tarde: "categoria" },
    };
    if (caminho === "equipes/equipe") return { predioId: "mecatronica", ativa: true, eventoId: "amostratec", categoriaId: "categoria" };
    if (caminho === "categorias/categoria")
      return { cursoId: "mecanica", turnoId: "tarde", ativa: true, eventoId: "amostratec" };
    if (caminho === "usuarios/pessoa") return { perfil: "publico", ativo: true };
    if (caminho === "configuracoes/amostratec/votacao") return { situacao: "aberto", regrasConfirmadas: true, inicioVotacao: Date.now()-60000, fimVotacao: Date.now()+60000 };
    throw Error("Caminho inesperado no teste.");
  });
}
it("resposta perdida recupera confirmação da mesma equipe no registro oficial", async () => {
  preparar({ falha: true, recuperado: { equipeId: "equipe" } });
  await expect(
    executar("registrarVoto", { categoriaId: "categoria", equipeId: "equipe" }),
  ).resolves.toEqual({ data: { confirmado: true } });
  expect(invalidar).toHaveBeenCalledWith("votos/amostratec/pessoa/categoria");
  expect(vi.mocked(requisitar).mock.calls.find(([, metodo]) => metodo === "PUT")?.[2]).toMatchObject({
    eventoId: "amostratec", usuarioId: "pessoa", equipeId: "equipe", perfilVotante: "publico", registradoEm: { ".sv": "timestamp" } });
});
it("reenvio já confirmado não escreve novamente", async () => {
  preparar({ existente: { equipeId: "equipe" } });
  await executar("registrarVoto", {
    categoriaId: "categoria",
    equipeId: "equipe",
  });
  expect(
    vi.mocked(requisitar).mock.calls.every(([, metodo]) => metodo !== "PUT"),
  ).toBe(true);
});
it("resposta concorrente de outra escolha não vira confirmação indevida", async () => {
  preparar({ falha: true, recuperado: { equipeId: "outra" } });
  await expect(
    executar("registrarVoto", { categoriaId: "categoria", equipeId: "equipe" }),
  ).rejects.toMatchObject({ code: "already-exists" });
});
it("falha sem registro confirmado não mostra sucesso", async () => {
  preparar({ falha: true });
  await expect(
    executar("registrarVoto", { categoriaId: "categoria", equipeId: "equipe" }),
  ).rejects.toThrow("Conexão interrompida");
});
it("preserva o erro original do PUT quando o GET de recuperação também falha", async () => {
  preparar();
  const original = vi.mocked(requisitar).getMockImplementation()!;
  let leituras = 0;
  const erroPut = Object.assign(Error("Gravação recusada"), { code: "database/401", metodo: "PUT" });
  vi.mocked(requisitar).mockImplementation(async (caminho, metodo, corpo) => {
    if (caminho.startsWith("votos/")) {
      if (metodo === "PUT") throw erroPut;
      if (++leituras > 1) throw Error("Leitura recusada");
    }
    return original(caminho, metodo, corpo);
  });
  await expect(executar("registrarVoto", { categoriaId: "categoria", equipeId: "equipe" })).rejects.toBe(erroPut);
});
it("período encerrado impede PUT mesmo com situação aberto", async () => {
  preparar();
  const original = vi.mocked(requisitar).getMockImplementation()!;
  vi.mocked(requisitar).mockImplementation(async (caminho, metodo, corpo) => caminho === "configuracoes/amostratec"
    ? { votacao: { situacao: "aberto", regrasConfirmadas: true, inicioVotacao: 1, fimVotacao: 2 } }
    : original(caminho, metodo, corpo));
  await expect(executar("registrarVoto", { categoriaId: "categoria", equipeId: "equipe" })).rejects.toThrow("período de votação foi encerrado");
  expect(vi.mocked(requisitar).mock.calls.some(([, metodo]) => metodo === "PUT")).toBe(false);
});

it("votação pausada não envia voto e explica a pausa", async () => {
  preparar();
  const original = vi.mocked(requisitar).getMockImplementation()!;
  vi.mocked(requisitar).mockImplementation(async (caminho, metodo, corpo) => caminho === "configuracoes/amostratec"
    ? { votacao: { situacao: "pausado", regrasConfirmadas: true, inicioVotacao: Date.now() - 60000, fimVotacao: Date.now() + 60000 } }
    : original(caminho, metodo, corpo));
  await expect(executar("registrarVoto", { categoriaId: "categoria", equipeId: "equipe" })).rejects.toThrow("pausada");
  expect(vi.mocked(requisitar).mock.calls.some(([, metodo]) => metodo === "PUT")).toBe(false);
});
it("professor com e-mail institucional não verificado recebe orientação, sem PUT", async () => {
  preparar();
  const original = vi.mocked(requisitar).getMockImplementation()!;
  vi.mocked(requisitar).mockImplementation(async (caminho, metodo, corpo) => caminho === "usuarios/pessoa"
    ? { perfil: "professor", ativo: true } : original(caminho, metodo, corpo));
  await expect(executar("registrarVoto", { categoriaId: "categoria", equipeId: "equipe" })).rejects.toThrow("identificação mudou");
});
it("pausa e retomada alteram somente a situação, com auditoria", async () => {
  preparar();
  const original = vi.mocked(requisitar).getMockImplementation()!;
  vi.mocked(requisitar).mockImplementation(async (caminho, metodo, corpo) =>
    caminho === "equipes" || caminho === "categorias" || caminho === "cursos" || caminho === "turnos" || caminho === "predios" ? null : original(caminho, metodo, corpo));
  await executar("administrar", { operacao: "alternarPausa" });
  const [atualizacoes] = vi.mocked(atualizarRaiz).mock.calls[0];
  expect(atualizacoes["configuracoes/amostratec/votacao/situacao"]).toBe("pausado");
  expect(Object.keys(atualizacoes).filter((c) => c.startsWith("configuracoes"))).toHaveLength(1);
  expect(Object.values(atualizacoes).some((v) => (v as { acao?: string })?.acao === "pausarVotacao")).toBe(true);
});
it("exclusão é recusada depois do primeiro voto da edição, sem escrita", async () => {
  preparar();
  const original = vi.mocked(requisitar).getMockImplementation()!;
  vi.mocked(requisitar).mockImplementation(async (caminho, metodo, corpo) =>
    caminho === "equipes" ? { equipe: { id: "equipe", ativa: true, eventoId: "amostratec", categoriaId: "categoria", predioId: "mecatronica", fotoUrl: "" } }
    : ["categorias", "cursos", "turnos", "predios"].includes(caminho) ? null
    : caminho === "configuracoes/amostratec" ? { votacao: { situacao: "pausado", regrasConfirmadas: true, inicioVotacao: 1, fimVotacao: Date.now() + 60000 } }
    : original(caminho, metodo, corpo));
  vi.mocked(existe).mockResolvedValue(true);
  await expect(executar("administrar", { operacao: "removerEquipe", id: "equipe" })).rejects.toThrow("antes do primeiro voto");
  expect(atualizarRaiz).not.toHaveBeenCalled();
  vi.mocked(existe).mockResolvedValue(false);
  await executar("administrar", { operacao: "arquivarEquipe", id: "equipe" });
  const [arquivamento] = vi.mocked(atualizarRaiz).mock.calls[0];
  expect(arquivamento).toMatchObject({ "equipes/equipe/ativa": false, "configuracoes/amostratec/projetosAtivos/categoria/mecatronica/equipe": null });
  expect(arquivamento).not.toHaveProperty("equipes/equipe");
});
it("promoção exige e-mail verificado e não altera senha, votos ou sessão", async () => {
  preparar();
  const original = vi.mocked(requisitar).getMockImplementation()!;
  let alvo: Record<string, unknown> = { id: "docente", nome: "Docente", email: "d@docente.senai.br", perfil: "professor", ativo: true };
  vi.mocked(requisitar).mockImplementation(async (caminho, metodo, corpo) => caminho === "usuarios/docente" ? alvo : original(caminho, metodo, corpo));
  await expect(executar("administrar", { operacao: "tornarAdministrador", id: "docente" })).rejects.toThrow("confirmar o e-mail");
  await expect(executar("administrar", { operacao: "tornarAdministrador", id: "pessoa" })).rejects.toThrow("próprio perfil");
  alvo = { ...alvo, verificacaoEmail: { email: "d@docente.senai.br", registradoEm: 1 } };
  await executar("administrar", { operacao: "tornarAdministrador", id: "docente" });
  const [promocao] = vi.mocked(atualizarRaiz).mock.calls[0];
  expect(Object.keys(promocao).filter((c) => !c.startsWith("auditoria/")).sort()).toEqual(["usuarios/docente/autorizacaoAdministrativa", "usuarios/docente/perfil"]);
  expect(promocao["usuarios/docente/autorizacaoAdministrativa"]).toMatchObject({ porUsuarioId: "pessoa" });
});
function prepararAssociacao(associado: boolean) {
  const configuracao = {
    votacao: { situacao: "encerrado", regrasConfirmadas: true, inicioVotacao: 1, fimVotacao: 2 },
    associacoes: { p1: { cat: associado } },
    categoriasPorCursoTurno: { mecanica_tarde: "cat" },
    projetosAtivos: associado ? {} : { cat: { p1: { a: true } } },
  };
  vi.mocked(requisitar).mockImplementation(async (caminho) => {
    const dados: Record<string, unknown> = {
      "configuracoes/mostra": { edicaoId: "amostratec" },
      categorias: { cat: { id: "cat", eventoId: "amostratec", cursoId: "mecanica", turnoId: "tarde", ativa: true } },
      "configuracoes/amostratec": configuracao,
      equipes: {
        a: { id: "a", eventoId: "amostratec", categoriaId: "cat", predioId: "p1", ativa: true },
        b: { id: "b", eventoId: "amostratec", categoriaId: "cat", predioId: "p1", ativa: false },
        c: { id: "c", eventoId: "amostratec", categoriaId: "cat", predioId: "p2", ativa: true },
      },
      cursos: {}, turnos: {}, predios: { p1: { id: "p1", ativo: true } },
    };
    if (caminho in dados) return dados[caminho];
    throw Error(`Caminho inesperado: ${caminho}`);
  });
}
it("desativar associação remove só o índice, sem tocar equipes, fotos ou votos", async () => {
  prepararAssociacao(false);
  await executar("administrar", { operacao: "associarCurso", cursoId: "mecanica", turnoId: "tarde", predioId: "p1", associado: false });
  expect(atualizarRaiz).toHaveBeenCalledWith({
    "configuracoes/amostratec/associacoes/p1/cat": false,
    "configuracoes/amostratec/projetosAtivos/cat/p1/a": null,
  });
});
it("reativar associação devolve ao índice somente as equipes ativas dela", async () => {
  prepararAssociacao(true);
  await executar("administrar", { operacao: "associarCurso", cursoId: "mecanica", turnoId: "tarde", predioId: "p1", associado: true });
  expect(atualizarRaiz).toHaveBeenCalledWith({
    "configuracoes/amostratec/associacoes/p1/cat": true,
    "configuracoes/amostratec/projetosAtivos/cat/p1/a": true,
  });
});
it("recusa concorrente é relida e tentada uma única vez", async () => {
  prepararAssociacao(true);
  const negado = Object.assign(Error("negado"), { code: "database/403" });
  vi.mocked(atualizarRaiz).mockRejectedValueOnce(negado).mockRejectedValueOnce(negado);
  await expect(executar("administrar", { operacao: "associarCurso", cursoId: "mecanica", turnoId: "tarde", predioId: "p1", associado: true }))
    .rejects.toThrow("O banco recusou a alteração da associação");
  expect(atualizarRaiz).toHaveBeenCalledTimes(2);
});
