import { autenticacao } from "../configuracoes/firebase";
import { estadoVotacao, perfilPorConta, resolverEdicao } from "../contratos/mostra";
import type { ConfiguracaoMostra, ConfiguracaoVotacao } from "../contratos/mostra";
import type { Categoria, Curso, Equipe, Predio, Turno, Usuario, Voto } from "../tipos";
import { agoraServidor, atualizarRaiz, consultar, existe, horarioServidor, invalidar, requisitar } from "./rest";
import { caminhoIndice, verificarAgendamento } from "./verificacao";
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
  inicioVotacao?: number;
  fimVotacao?: number;
};
const recusada = (erro: unknown) => /^database\/40[13]$/.test((erro as { code?: string })?.code || "");
// Traduz recusas das Security Rules em orientação específica, preservando outros erros.
async function comRegras<T>(acao: () => Promise<T>, explicacao: string): Promise<T> {
  try { return await acao(); }
  catch (erro) { if (recusada(erro)) throw Object.assign(Error(explicacao), { code: (erro as { code?: string }).code }); throw erro; }
}
const auditoria = (uid: string, acao: string, alvoId: string, eventoId: string) => ({
  [`auditoria/${crypto.randomUUID()}`]: { usuarioId: uid, acao, alvoId, eventoId, registradoEm: horarioServidor },
});
async function dadosEdicao(edicao: string) {
  const [equipes, categorias, cursos, turnos, predios, configuracao] = await Promise.all([
    requisitar<Record<string, Equipe> | null>("equipes"),
    requisitar<Record<string, Categoria> | null>("categorias"),
    consultar<Record<string, Curso> | null>("cursos"),
    consultar<Record<string, Turno> | null>("turnos"),
    consultar<Record<string, Predio> | null>("predios"),
    requisitar<ConfiguracaoMostra | null>(`configuracoes/${edicao}`),
  ]);
  return { edicaoId: edicao, equipes: Object.values(equipes || {}), categorias: Object.values(categorias || {}),
    cursos: Object.values(cursos || {}), turnos: Object.values(turnos || {}), predios: Object.values(predios || {}),
    configuracao: configuracao || {} };
}
// Inclui no índice as equipes ativas ainda não indexadas (dados anteriores a esta versão)
// e remove entradas incoerentes. As regras só aceitam entradas que correspondem a equipes ativas.
export async function reconciliarIndice(edicao: string) {
  const d = await dadosEdicao(edicao);
  const indice = d.configuracao.projetosAtivos || {};
  const atualizacoes: Record<string, unknown> = {};
  for (const e of d.equipes)
    if (e.eventoId === edicao && e.ativa && d.configuracao.associacoes?.[e.predioId]?.[e.categoriaId] === true &&
      d.predios.some((p) => p.id === e.predioId && p.ativo) && !indice[e.categoriaId]?.[e.predioId]?.[e.id])
      atualizacoes[caminhoIndice(edicao, e.categoriaId, e.predioId, e.id)] = true;
  for (const [categoria, predios] of Object.entries(indice))
    for (const [predio, equipes] of Object.entries(predios || {}))
      for (const id of Object.keys(equipes || {})) {
        const e = d.equipes.find((x) => x.id === id);
        if (!e || !e.ativa || e.eventoId !== edicao || e.categoriaId !== categoria || e.predioId !== predio ||
          d.configuracao.associacoes?.[predio]?.[categoria] !== true)
          atualizacoes[caminhoIndice(edicao, categoria, predio, id)] = null;
      }
  if (Object.keys(atualizacoes).length) await atualizarRaiz(atualizacoes);
  return d;
}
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
    const conta = autenticacao.currentUser!;
    if (!conta.emailVerified)
      throw Error("Seu e-mail precisa ser confirmado.");
    if (perfilPorConta(conta) !== usuario.perfil)
      throw Error("Sua identificação mudou. Use “Atualizar acesso” ou entre novamente antes de votar.");
    const controle = configuracao?.votacao;
    const agora = agoraServidor();
    const estado = controle ? estadoVotacao(controle, agora) : "planejamento";
    if (estado === "encerrada") throw Error("O período de votação foi encerrado.");
    if (estado === "pausada") throw Error("A votação está pausada pela organização.");
    if (estado !== "aberta" || !controle?.regrasConfirmadas)
      throw Error("A votação ainda não está no período permitido.");
    if (!equipe.ativa || !categoria.ativa || equipe.eventoId !== edicao || categoria.eventoId !== edicao || equipe.categoriaId !== dados.categoriaId ||
      configuracao.associacoes?.[equipe.predioId]?.[dados.categoriaId!] !== true ||
      configuracao.categoriasPorCursoTurno?.[`${categoria.cursoId}_${categoria.turnoId}`] !== dados.categoriaId)
      throw Error("Este projeto não está disponível nesta categoria. Atualize a página.");
    try {
      // Gravação direta: as Security Rules validam identidade, perfil, horário e unicidade.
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
  if (dados.operacao === "salvarEquipe") {
    const caminho = `equipes/${dados.id}`;
    const anterior = await requisitar<Equipe | null>(caminho);
    const registro = {
      ...dados.registro,
      id: dados.id,
      eventoId: edicao,
      criadoEm: anterior?.criadoEm || horarioServidor,
      atualizadoEm: horarioServidor,
    } as unknown as Equipe;
    // Equipe, índice de projetos ativos e eventual saída do índice anterior: uma única escrita.
    const atualizacoes: Record<string, unknown> = { [caminho]: registro };
    // Equipe de associação desativada continua editável no mesmo lugar, mas fora do índice (sem votos novos).
    const associada = registro.ativa && (await requisitar<boolean | null>(
      `configuracoes/${edicao}/associacoes/${registro.predioId}/${registro.categoriaId}`)) === true;
    if (associada) atualizacoes[caminhoIndice(edicao, registro.categoriaId, registro.predioId, dados.id!)] = true;
    if (anterior?.ativa && (anterior.categoriaId !== registro.categoriaId || anterior.predioId !== registro.predioId))
      atualizacoes[caminhoIndice(anterior.eventoId, anterior.categoriaId, anterior.predioId, dados.id!)] = null;
    await atualizarRaiz(atualizacoes);
  } else if (dados.operacao === "removerEquipe" || dados.operacao === "arquivarEquipe") {
    const excluir = dados.operacao === "removerEquipe";
    const d = await reconciliarIndice(edicao);
    const equipe = d.equipes.find((e) => e.id === dados.id);
    if (!equipe || equipe.eventoId !== edicao) throw Error("Equipe não encontrada nesta edição. Atualize a página.");
    const controle = d.configuracao.votacao;
    if (controle && estadoVotacao(controle, agoraServidor()) === "aberta")
      throw Error("Pause ou encerre a votação antes de excluir ou arquivar uma equipe.");
    if (excluir && (await existe(`votos/${edicao}`)))
      throw Error("A edição já possui votos. Exclusões definitivas só são permitidas antes do primeiro voto; arquive a equipe para preservar o histórico.");
    if (!excluir && !equipe.ativa) return { data: { arquivada: true } };
    const atualizacoes: Record<string, unknown> = excluir
      ? { [`equipes/${equipe.id}`]: null, ...(equipe.fotoUrl === `rtdb:${equipe.id}` ? { [`imagens/${equipe.id}`]: null } : {}) }
      : { [`equipes/${equipe.id}/ativa`]: false, [`equipes/${equipe.id}/atualizadoEm`]: horarioServidor };
    if (equipe.ativa) atualizacoes[caminhoIndice(edicao, equipe.categoriaId, equipe.predioId, equipe.id)] = null;
    await comRegras(() => atualizarRaiz({ ...atualizacoes, ...auditoria(uid, excluir ? "excluirEquipe" : "arquivarEquipe", equipe.id, edicao) }),
      "Operação recusada pelo banco. Verifique se a votação está aberta, se a edição já possui votos ou se esta é a última equipe de uma categoria obrigatória com votação agendada.");
    invalidar("equipes");
    return { data: excluir ? { excluida: true } : { arquivada: true } };
  } else if (dados.operacao === "agendarVotacao") {
    const d = await reconciliarIndice(edicao);
    const atual = d.configuracao.votacao || { situacao: "planejamento", inicioVotacao: 0, fimVotacao: 0, regrasConfirmadas: false };
    const agora = agoraServidor();
    if (estadoVotacao(atual, agora) === "encerrada") throw Error("A votação foi encerrada e não pode ser reaberta.");
    const horarios = { inicioVotacao: dados.inicioVotacao || 0, fimVotacao: dados.fimVotacao || 0 };
    const pendentes = verificarAgendamento(d, horarios, atual, agora).filter((i) => !i.aprovado);
    if (pendentes.length) throw Error(pendentes.map((i) => `${i.titulo}: ${i.detalhe}`).join(" "));
    const registro: ConfiguracaoVotacao = { situacao: atual.situacao === "pausado" ? "pausado" : "aberto", ...horarios, regrasConfirmadas: true };
    await comRegras(() => atualizarRaiz({ [`configuracoes/${edicao}/votacao`]: registro, ...auditoria(uid, "agendarVotacao", edicao, edicao) }),
      "Agendamento recusado pelo banco. Atualize a página e confira horários, equipes e categorias obrigatórias.");
  } else if (dados.operacao === "alternarPausa" || dados.operacao === "encerrarVotacao") {
    const atual = await requisitar<ConfiguracaoVotacao | null>(`configuracoes/${edicao}/votacao`);
    const estado = atual ? estadoVotacao(atual, agoraServidor()) : "planejamento";
    if (!atual || estado === "planejamento") throw Error("Agende a votação antes desta operação.");
    if (estado === "encerrada") throw Error("A votação já foi encerrada.");
    const situacao = dados.operacao === "encerrarVotacao" ? "encerrado" : atual.situacao === "pausado" ? "aberto" : "pausado";
    if (situacao === "aberto") await reconciliarIndice(edicao);
    const acao = situacao === "encerrado" ? "encerrarVotacao" : situacao === "pausado" ? "pausarVotacao" : "retomarVotacao";
    // Somente a situação muda: horários e votos permanecem intactos.
    await comRegras(() => atualizarRaiz({ [`configuracoes/${edicao}/votacao/situacao`]: situacao, ...auditoria(uid, acao, edicao, edicao) }),
      situacao === "aberto" ? "Retomada recusada: confira se o período não terminou e se as categorias obrigatórias possuem projetos." : "Operação recusada pelo banco. Atualize a página.");
    return { data: { situacao } };
  } else if (dados.operacao === "tornarAdministrador") {
    if (!dados.id || dados.id === uid) throw Error("Não é possível alterar o próprio perfil.");
    const alvo = await requisitar<Usuario | null>(`usuarios/${dados.id}`);
    if (!alvo) throw Error("Usuário não encontrado.");
    if (alvo.perfil === "administrador") return { data: { autorizado: true } };
    if (!alvo.ativo) throw Error("Contas inativas não podem ser autorizadas.");
    if (alvo.verificacaoEmail?.email !== alvo.email) throw Error("O usuário precisa confirmar o e-mail e entrar novamente antes da autorização.");
    await comRegras(() => atualizarRaiz({
      [`usuarios/${alvo.id}/perfil`]: "administrador",
      [`usuarios/${alvo.id}/autorizacaoAdministrativa`]: { porUsuarioId: uid, registradoEm: horarioServidor },
      ...auditoria(uid, "tornarAdministrador", alvo.id, edicao),
    }), "Autorização recusada pelo banco. Confirme que sua conta administrativa está ativa e com e-mail verificado e que o usuário confirmou o e-mail.");
    invalidar("usuarios");
    return { data: { autorizado: true } };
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
    // Associação e índice de projetos ativos mudam juntos (tudo ou nada). Equipes, fotos e votos
    // nunca são tocados: desativar apenas impede novos votos; reativar devolve os projetos ativos.
    const montar = async () => {
      const d = await dadosEdicao(edicao);
      const predio = d.predios.find((p) => p.id === dados.predioId);
      if (dados.associado && !predio?.ativo) throw Error("Este prédio está inativo e não pode receber associações.");
      const atualizacoes: Record<string, unknown> = { [`configuracoes/${edicao}/associacoes/${dados.predioId}/${id}`]: !!dados.associado };
      if (dados.associado) {
        for (const e of d.equipes)
          if (e.eventoId === edicao && e.ativa && e.categoriaId === id && e.predioId === dados.predioId)
            atualizacoes[caminhoIndice(edicao, id, dados.predioId!, e.id)] = true;
      } else {
        for (const equipe of Object.keys(d.configuracao.projetosAtivos?.[id]?.[dados.predioId!] || {}))
          atualizacoes[caminhoIndice(edicao, id, dados.predioId!, equipe)] = null;
      }
      return atualizacoes;
    };
    const explicacao = "O banco recusou a alteração da associação. Confirme que sua conta é de administrador ativo (com e-mail verificado, se foi promovida pelo painel) e atualize a página.";
    try {
      await comRegras(async () => atualizarRaiz(await montar()), explicacao);
    } catch (erro) {
      // Uma equipe pode ter sido criada ou arquivada entre a leitura e a escrita: relê e tenta uma vez.
      if (!recusada(erro)) throw erro;
      await comRegras(async () => atualizarRaiz(await montar()), explicacao);
    }
  } else throw Error("Operação administrativa indisponível.");
  return { data: { salvo: true } };
}
