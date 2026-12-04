import { autenticacao } from "../configuracoes/firebase";
import { resolverEdicao } from "../contratos/mostra";
import type { ConfiguracaoMostra } from "../contratos/mostra";
import type { Categoria, Equipe, Usuario, Voto } from "../tipos";
import { agoraServidor, consultar, horarioServidor, invalidar, requisitar } from "./rest";
async function edicaoAtual() {
  const interna = await consultar<{ edicaoId?: string } | null>(
    "configuracoes/mostra",
  );
  if (interna?.edicaoId) return interna.edicaoId;
  const legados = await consultar<Record<string, unknown> | null>("eventos");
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
  edicaoId?: string;
  escopo?: string;
  confirmacao?: string;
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
    const [equipe, categoria, usuario, configuracao] = await Promise.all([
      requisitar<Equipe>(`equipes/${dados.equipeId}`),
      requisitar<Categoria>(`categorias/${dados.categoriaId}`),
      requisitar<Usuario>(`usuarios/${uid}`),
      requisitar<ConfiguracaoMostra>(`configuracoes/${edicao}`),
    ]);
    if (!equipe || !categoria || !usuario)
      throw Error("Equipe ou categoria indisponível.");
    if (!usuario.ativo || !["publico", "professor"].includes(usuario.perfil))
      throw Error("Sua conta não está autorizada a votar.");
    if (usuario.perfil === "publico" && !autenticacao.currentUser?.emailVerified)
      throw Error("Seu e-mail precisa ser confirmado.");
    const controle = configuracao?.votacao;
    if (!controle || controle.situacao !== "aberto" || !controle.regrasConfirmadas)
      throw Error("A votação ainda não está aberta.");
    const agora = agoraServidor();
    if (controle.fimVotacao > 0 && agora > controle.fimVotacao)
      throw Error("O período de votação foi encerrado.");
    if (controle.inicioVotacao <= 0 || agora < controle.inicioVotacao || controle.fimVotacao <= controle.inicioVotacao)
      throw Error("A votação ainda não está no período permitido.");
    if (!equipe.ativa || !categoria.ativa || equipe.eventoId !== edicao || categoria.eventoId !== edicao || equipe.categoriaId !== dados.categoriaId ||
      configuracao.associacoes?.[equipe.predioId]?.[dados.categoriaId!] !== true ||
      configuracao.categoriasPorCursoTurno?.[`${categoria.cursoId}_${categoria.turnoId}`] !== dados.categoriaId)
      throw Error("Este projeto não está disponível nesta categoria. Atualize a página.");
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
      let recuperado: Voto | null;
      try {
        recuperado = await conferir();
      } catch (recuperacao) {
        if ((recuperacao as { code?: string }).code === "already-exists") throw recuperacao;
        // Uma falha no GET de recuperação nunca substitui a causa do PUT.
        throw erro;
      }
      if (!recuperado) throw erro;
      invalidar(caminho);
    }
    return { data: { confirmado: true } };
  }
  if (nome !== "administrar") throw Error("Operação indisponível.");
  if (dados.operacao === "apagarVotacoes") {
    if (dados.confirmacao !== "APAGAR VOTACOES" || !["atual", "todas"].includes(dados.escopo || "") || dados.edicaoId !== edicao)
      throw Error("Revise a edição e as duas verificações antes de apagar.");
    const [usuario, configuracao] = await Promise.all([
      requisitar<Usuario>(`usuarios/${uid}`),
      requisitar<ConfiguracaoMostra>(`configuracoes/${edicao}`),
    ]);
    if (!usuario?.ativo || usuario.perfil !== "administrador") throw Error("Somente administradores podem apagar votações.");
    if (!["pausado", "encerrado"].includes(configuracao?.votacao?.situacao || "")) throw Error("Pause ou encerre a votação antes de apagar.");
    const caminhos = ["votos", "rankings", "resumos", "agregacoes"].map(raiz => dados.escopo === "todas" ? raiz : `${raiz}/${edicao}`);
    await requisitar("", "PATCH", Object.fromEntries(caminhos.map(caminho => [caminho, null])));
    caminhos.forEach(invalidar);
    return { data: { apagado: true } };
  }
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
    const configuracao = await consultar<{
      categoriasPorCursoTurno?: Record<string, string>;
    } | null>(`configuracoes/${edicao}`);
    if (
      configuracao?.categoriasPorCursoTurno?.[
        `${dados.cursoId}_${dados.turnoId}`
      ] !== id
    )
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
