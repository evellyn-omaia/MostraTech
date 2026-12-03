import { autenticacao } from "../configuracoes/firebase";
import { resolverEdicao } from "../contratos/mostra";
import type { Categoria, Equipe, Usuario, Voto } from "../tipos";
import { horarioServidor, invalidar, requisitar } from "./rest";
async function edicaoAtual() {
  const [interna, legados] = await Promise.all([
    requisitar<{ edicaoId?: string } | null>("configuracoes/mostra"),
    requisitar<Record<string, unknown> | null>("eventos"),
  ]);
  return resolverEdicao(interna, legados);
}
type Operacao = {
  operacao?: string;
  id?: string;
  registro?: Record<string, unknown>;
  cursoId?: string;
  turnoId?: string;
  predioId?: string;
  associado?: boolean;
  categoriaId?: string;
  equipeId?: string;
};
export async function executar(nome: string, dados: Operacao) {
  const edicao = await edicaoAtual();
  const uid = autenticacao.currentUser?.uid;
  if (!uid) throw Error("Sessão encerrada.");
  if (nome === "registrarVoto") {
    const caminho = `votos/${edicao}/${uid}/${dados.categoriaId}`;
    const conferir = async () => {
      const existente = await requisitar<Voto | null>(caminho);
      if (existente && existente.equipeId !== dados.equipeId)
        throw Object.assign(Error("Categoria já concluída."), {
          code: "already-exists",
        });
      return existente;
    };
    if (await conferir()) {
      invalidar(caminho);
      return { data: { confirmado: true } };
    }
    const [equipe, categoria, usuario] = await Promise.all([
      requisitar<Equipe>(`equipes/${dados.equipeId}`),
      requisitar<Categoria>(`categorias/${dados.categoriaId}`),
      requisitar<Usuario>(`usuarios/${uid}`),
    ]);
    if (!equipe || !categoria || !usuario)
      throw Error("Equipe ou categoria indisponível.");
    try {
      await requisitar(caminho, "PUT", {
        eventoId: edicao,
        usuarioId: uid,
        categoriaId: dados.categoriaId,
        equipeId: dados.equipeId,
        cursoId: categoria.cursoId,
        turnoId: categoria.turnoId,
        predioId: equipe.predioId,
        perfilVotante: usuario.perfil,
        registradoEm: horarioServidor,
      });
    } catch (erro) {
      // Uma resposta perdida ou concorrente é resolvida pelo registro oficial.
      if (!(await conferir())) throw erro;
      invalidar(caminho);
    }
    return { data: { confirmado: true } };
  }
  if (nome !== "administrar") throw Error("Operação indisponível.");
  if (dados.operacao === "salvarEquipe") {
    const caminho = `equipes/${dados.id}`;
    const anterior = await requisitar<Equipe | null>(caminho);
    await requisitar(caminho, "PUT", {
      ...dados.registro,
      id: dados.id,
      eventoId: edicao,
      criadoEm: anterior?.criadoEm || horarioServidor,
      atualizadoEm: horarioServidor,
    });
  } else if (dados.operacao === "removerEquipe") {
    // Arquivar sempre: nunca apagar históricos ou votos.
    await requisitar(`equipes/${dados.id}`, "PATCH", {
      ativa: false,
      atualizadoEm: horarioServidor,
    });
    return { data: { arquivada: true } };
  } else if (dados.operacao === "configurarVotacao") {
    await requisitar(`configuracoes/${edicao}/votacao`, "PUT", dados.registro);
  } else if (dados.operacao === "associarCurso") {
    const categorias = await requisitar<Record<string, Categoria> | null>(
      "categorias",
    );
    const categoria = Object.values(categorias || {}).find(
      (c) =>
        c.eventoId === edicao &&
        c.cursoId === dados.cursoId &&
        c.turnoId === dados.turnoId,
    );
    const id = categoria?.id || `${edicao}_${dados.cursoId}_${dados.turnoId}`;
    if (!categoria)
      await requisitar(`categorias/${id}`, "PUT", {
        id,
        eventoId: edicao,
        cursoId: dados.cursoId,
        turnoId: dados.turnoId,
        ativa: true,
        obrigatoria: false,
      });
    // O índice e a associação usam registros já existentes, validados no servidor.
    await requisitar(
      `configuracoes/${edicao}/categoriasPorCursoTurno/${dados.cursoId}_${dados.turnoId}`,
      "PUT",
      id,
    );
    await requisitar(
      `configuracoes/${edicao}/associacoes/${dados.predioId}/${id}`,
      "PUT",
      dados.associado,
    );
  } else throw Error("Operação administrativa indisponível.");
  return { data: { salvo: true } };
}
