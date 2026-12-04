import { beforeEach, expect, it, vi } from "vitest";
import { executar } from "../servicos/operacoes";
import { invalidar, requisitar } from "../servicos/rest";
vi.mock("../configuracoes/firebase", () => ({
  autenticacao: { currentUser: { uid: "pessoa", emailVerified: true } },
}));
vi.mock("../servicos/rest", () => ({
  requisitar: vi.fn(),
  consultar: (...args: unknown[]) =>
    (requisitar as (...args: unknown[]) => unknown)(...args),
  invalidar: vi.fn(),
  horarioServidor: { ".sv": "timestamp" },
  agoraServidor: () => Date.now(),
}));
beforeEach(() => {
  vi.clearAllMocks();
});
it("limpeza exige administrador, votação fechada, edição atual e confirmação", async () => {
  let perfil = "publico", situacao = "aberto";
  vi.mocked(requisitar).mockImplementation(async (caminho, metodo) => {
    if (caminho === "configuracoes/mostra") return { edicaoId: "amostratec" };
    if (caminho === "usuarios/pessoa") return { perfil, ativo: true };
    if (caminho === "configuracoes/amostratec") return { votacao: { situacao } };
    if (caminho === "" && metodo === "PATCH") return null;
    throw Error("Caminho inesperado");
  });
  const dados = { operacao: "apagarVotacoes", edicaoId: "amostratec", escopo: "atual", confirmacao: "APAGAR VOTACOES" };
  await expect(executar("administrar", { ...dados, confirmacao: "" })).rejects.toThrow("duas verificações");
  await expect(executar("administrar", { ...dados, edicaoId: "outra" })).rejects.toThrow("edição");
  await expect(executar("administrar", dados)).rejects.toThrow("administradores");
  perfil = "administrador";
  await expect(executar("administrar", dados)).rejects.toThrow("Pause ou encerre");
  expect(vi.mocked(requisitar).mock.calls.some(([, metodo]) => metodo === "PATCH")).toBe(false);
  situacao = "pausado";
  await executar("administrar", dados);
  expect(requisitar).toHaveBeenCalledWith("", "PATCH", { "votos/amostratec": null, "rankings/amostratec": null, "resumos/amostratec": null, "agregacoes/amostratec": null });
  await executar("administrar", { ...dados, escopo: "todas" });
  expect(requisitar).toHaveBeenCalledWith("", "PATCH", { votos: null, rankings: null, resumos: null, agregacoes: null });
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
    throw Error("Caminho inesperado no teste.");
  });
}
it("resposta perdida recupera confirmação da mesma equipe no registro oficial", async () => {
  preparar({ falha: true, recuperado: { equipeId: "equipe" } });
  await expect(
    executar("registrarVoto", { categoriaId: "categoria", equipeId: "equipe" }),
  ).resolves.toEqual({ data: { confirmado: true } });
  expect(invalidar).toHaveBeenCalledWith("votos/amostratec/pessoa/categoria");
  expect(requisitar).toHaveBeenCalledWith(
    "votos/amostratec/pessoa/categoria",
    "PUT",
    expect.objectContaining({
      usuarioId: "pessoa",
      registradoEm: { ".sv": "timestamp" },
    }),
  );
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
