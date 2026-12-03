import { getAuth } from "firebase-admin/auth";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import {
  auditar,
  banco,
  chave,
  mostraAtual,
  objeto,
  usuario,
} from "./infraestrutura";
import { CURSOS, PREDIOS, TURNOS } from "./contratos/mostra";
import type { ConfiguracaoVotacao } from "./contratos/mostra";
const texto = (valor: unknown, maximo: number) => {
  if (typeof valor !== "string" || !valor.trim() || valor.length > maximo)
    throw new HttpsError(
      "invalid-argument",
      "Preencha os campos obrigatórios.",
    );
  return valor.trim();
};
async function equipePossuiVotos(edicaoId: string, equipeId: string) {
  const votos = (await banco.ref(`votos/${edicaoId}`).get()).val() as Record<
    string,
    Record<string, { equipeId: string }>
  > | null;
  return Object.values(votos || {}).some((categorias) =>
    Object.values(categorias).some((v) => v.equipeId === equipeId),
  );
}
export const administrar = onCall(async (requisicao) => {
  await usuario(requisicao.auth?.uid, true);
  const dados = objeto(requisicao.data),
    uid = requisicao.auth!.uid;
  const { edicaoId, configuracao, votacao } = await mostraAtual();
  const operacao = dados.operacao;
  if (operacao === "associarCurso") {
    if (votacao.situacao === "aberto")
      throw new HttpsError(
        "failed-precondition",
        "Pause a votação antes de alterar a organização.",
      );
    const cursoId = chave(dados.cursoId),
      turnoId = chave(dados.turnoId),
      predioId = chave(dados.predioId);
    if (
      !CURSOS.includes(cursoId as (typeof CURSOS)[number]) ||
      !TURNOS.includes(turnoId as (typeof TURNOS)[number]) ||
      !PREDIOS.includes(predioId as (typeof PREDIOS)[number]) ||
      typeof dados.associado !== "boolean"
    )
      throw new HttpsError("invalid-argument", "Associação inválida.");
    for (const caminho of [
      `cursos/${cursoId}`,
      `turnos/${turnoId}`,
      `predios/${predioId}`,
    ])
      if (!(await banco.ref(caminho).get()).val()?.ativo)
        throw new HttpsError(
          "failed-precondition",
          "Registro básico indisponível.",
        );
    const existentes = (await banco.ref("categorias").get()).val() as Record<
      string,
      { eventoId: string; cursoId: string; turnoId: string }
    > | null;
    const categoriaLegada = Object.entries(existentes || {}).find(
      ([, c]) =>
        c.eventoId === edicaoId &&
        c.cursoId === cursoId &&
        c.turnoId === turnoId,
    );
    const categoriaId =
      categoriaLegada?.[0] || `${edicaoId}_${cursoId}_${turnoId}`;
    const atualizacoes: Record<string, unknown> = {
      [`configuracoes/${edicaoId}/associacoes/${predioId}/${categoriaId}`]:
        dados.associado,
    };
    if (!categoriaLegada)
      atualizacoes[`categorias/${categoriaId}`] = {
        id: categoriaId,
        eventoId: edicaoId,
        cursoId,
        turnoId,
        ativa: true,
        obrigatoria: false,
      };
    await banco.ref().update(atualizacoes);
    await auditar(uid, "associarCurso", categoriaId, null, {
      predioId,
      associado: dados.associado,
    });
    return { salvo: true };
  }
  if (operacao === "configurarVotacao") {
    const registro = objeto(dados.registro);
    if (
      !["planejamento", "aberto", "pausado", "encerrado"].includes(
        String(registro.situacao),
      ) ||
      typeof registro.regrasConfirmadas !== "boolean" ||
      !Number.isFinite(registro.inicioVotacao) ||
      !Number.isFinite(registro.fimVotacao)
    )
      throw new HttpsError("invalid-argument", "Revise o período de votação.");
    const nova: ConfiguracaoVotacao = {
      situacao: registro.situacao as ConfiguracaoVotacao["situacao"],
      inicioVotacao: Number(registro.inicioVotacao),
      fimVotacao: Number(registro.fimVotacao),
      regrasConfirmadas: registro.regrasConfirmadas,
    };
    if (
      nova.situacao === "aberto" &&
      (!nova.regrasConfirmadas ||
        nova.inicioVotacao <= 0 ||
        nova.fimVotacao <= nova.inicioVotacao)
    )
      throw new HttpsError(
        "failed-precondition",
        "Confirme as regras e os horários antes de abrir.",
      );
    await banco.ref(`configuracoes/${edicaoId}/votacao`).set(nova);
    await auditar(uid, "configurarVotacao", edicaoId, votacao, nova);
    return { salvo: true };
  }
  if (operacao !== "salvarEquipe" && operacao !== "removerEquipe")
    throw new HttpsError("invalid-argument", "Operação inválida.");
  const id = chave(dados.id);
  const destino = banco.ref(`equipes/${id}`);
  const anterior = (await destino.get()).val();
  if (anterior && anterior.eventoId !== edicaoId)
    throw new HttpsError("permission-denied", "Registro de outra edição.");
  if (operacao === "removerEquipe") {
    if (!anterior) return { removida: true };
    if (votacao.situacao === "aberto")
      throw new HttpsError(
        "failed-precondition",
        "Pause a votação antes de remover ou arquivar equipes.",
      );
    const temVotos = await equipePossuiVotos(edicaoId, id);
    const registro = temVotos
      ? { ...anterior, ativa: false, atualizadoEm: Date.now() }
      : null;
    await auditar(
      uid,
      temVotos ? "arquivarEquipe" : "removerEquipe",
      id,
      anterior,
      registro,
    );
    await destino.set(registro);
    return { arquivada: temVotos, removida: !temVotos };
  }
  const registro = objeto(dados.registro);
  const categoriaId = chave(registro.categoriaId),
    predioId = chave(registro.predioId);
  const categoria = (await banco.ref(`categorias/${categoriaId}`).get()).val();
  if (
    !categoria?.ativa ||
    categoria.eventoId !== edicaoId ||
    !PREDIOS.includes(predioId as (typeof PREDIOS)[number]) ||
    !configuracao.associacoes?.[predioId]?.[categoriaId]
  )
    throw new HttpsError(
      "failed-precondition",
      "Associe o curso e turno ao prédio na seção Cursos.",
    );
  const mudouOrganizacao =
    anterior &&
    (anterior.categoriaId !== categoriaId || anterior.predioId !== predioId);
  const mudouDisponibilidade = anterior && anterior.ativa !== registro.ativa;
  if (
    (!anterior || mudouOrganizacao || mudouDisponibilidade) &&
    votacao.situacao === "aberto"
  )
    throw new HttpsError(
      "failed-precondition",
      "Pause a votação antes de alterar as equipes participantes.",
    );
  if (mudouOrganizacao && (await equipePossuiVotos(edicaoId, id)))
    throw new HttpsError(
      "failed-precondition",
      "Uma equipe com votos não pode mudar de curso, turno ou prédio.",
    );
  if (
    typeof registro.ativa !== "boolean" ||
    typeof registro.fotoUrl !== "string" ||
    registro.fotoUrl.length > 2048 ||
    (registro.fotoUrl && !registro.fotoUrl.startsWith("https://"))
  )
    throw new HttpsError("invalid-argument", "Fotografia inválida.");
  const equipe = {
    id,
    eventoId: edicaoId,
    nomeProjeto: texto(registro.nomeProjeto, 120),
    descricao: texto(registro.descricao, 1500),
    categoriaId,
    predioId,
    ativa: registro.ativa,
    fotoUrl: registro.fotoUrl,
    criadoEm: anterior?.criadoEm || Date.now(),
    atualizadoEm: Date.now(),
  };
  await auditar(uid, "salvarEquipe", id, anterior, equipe);
  await destino.set(equipe);
  return { salvo: true };
});
export const autorizarUpload = onCall(async (requisicao) => {
  await usuario(requisicao.auth?.uid, true);
  const uid = requisicao.auth!.uid;
  const conta = await getAuth().getUser(uid);
  await getAuth().setCustomUserClaims(uid, {
    ...conta.customClaims,
    administrador: true,
    ativo: true,
  });
  return { autorizado: true };
});
