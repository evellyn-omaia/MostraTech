import { beforeEach, expect, it, vi } from "vitest";
import { executar } from "../servicos/operacoes";
import { invalidar, requisitar } from "../servicos/rest";
vi.mock("../configuracoes/firebase", () => ({
  autenticacao: { currentUser: { uid: "pessoa" } },
}));
vi.mock("../servicos/rest", () => ({
  requisitar: vi.fn(),
  invalidar: vi.fn(),
  horarioServidor: { ".sv": "timestamp" },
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
    if (caminho === "equipes/equipe") return { predioId: "mecatronica" };
    if (caminho === "categorias/categoria")
      return { cursoId: "mecanica", turnoId: "tarde" };
    if (caminho === "usuarios/pessoa") return { perfil: "publico" };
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
