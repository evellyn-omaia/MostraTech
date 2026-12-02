import { initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onValueCreated } from "firebase-functions/v2/database";
initializeApp();
const banco = getDatabase();
const chave = (valor: unknown): string => {
  if (typeof valor !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(valor))
    throw new HttpsError("invalid-argument", "Identificador inválido.");
  return valor;
};
async function usuario(uid?: string, administrador = false) {
  if (!uid) throw new HttpsError("unauthenticated", "Entre novamente.");
  const registro = (await banco.ref(`usuarios/${uid}`).get()).val();
  if (
    !registro?.ativo ||
    !["publico", "professor", "administrador"].includes(registro.perfil) ||
    (administrador && registro.perfil !== "administrador")
  )
    throw new HttpsError("permission-denied", "Acesso não autorizado.");
  return registro;
}
export const registrarVoto = onCall(async (requisicao) => {
  const perfil = await usuario(requisicao.auth?.uid);
  if (perfil.perfil === "administrador")
    throw new HttpsError(
      "permission-denied",
      "Administradores não participam da votação.",
    );
  const { eventoId, categoriaId, equipeId } = requisicao.data;
  [eventoId, categoriaId, equipeId].forEach(chave);
  const uid = requisicao.auth!.uid;
  const destino = banco.ref(`votos/${eventoId}/${uid}/${categoriaId}`);
  const anterior = (await destino.get()).val();
  if (anterior) {
    if (anterior.equipeId === equipeId) return { confirmado: true };
    throw new HttpsError("already-exists", "Você já votou nesta categoria.");
  }
  const [evento, categoria, equipe, configuracao] = await Promise.all(
    [
      `eventos/${eventoId}`,
      `categorias/${categoriaId}`,
      `equipes/${equipeId}`,
      `configuracoes/${eventoId}`,
    ].map(async (caminho) => (await banco.ref(caminho).get()).val()),
  );
  const agora = Date.now();
  if (
    !evento ||
    evento.situacao !== "aberto" ||
    !evento.inicioVotacao ||
    !evento.fimVotacao ||
    agora < evento.inicioVotacao ||
    agora > evento.fimVotacao
  )
    throw new HttpsError("failed-precondition", "A votação não está aberta.");
  if (!configuracao?.regrasConfirmadas)
    throw new HttpsError(
      "failed-precondition",
      "A organização ainda está confirmando as regras.",
    );
  if (
    !categoria?.ativa ||
    categoria.eventoId !== eventoId ||
    !equipe?.ativa ||
    equipe.eventoId !== eventoId ||
    equipe.categoriaId !== categoriaId ||
    !configuracao.associacoes?.[equipe.predioId]?.[categoriaId]
  )
    throw new HttpsError(
      "failed-precondition",
      "Projeto indisponível para votação.",
    );
  const voto = {
    eventoId,
    categoriaId,
    equipeId,
    usuarioId: uid,
    perfilVotante: perfil.perfil,
    registradoEm: agora,
  };
  const resultado = await destino.transaction((atual) =>
    atual === null ? voto : undefined,
  );
  if (!resultado.committed && resultado.snapshot.val()?.equipeId !== equipeId)
    throw new HttpsError("already-exists", "Você já votou nesta categoria.");
  return { confirmado: true };
});
// Cada UID ocupa uma única entrada. Reexecuções substituem a mesma entrada, sem incrementar contadores.
export const agregarVoto = onValueCreated(
  { ref: "/votos/{eventoId}/{uid}/{categoriaId}", retry: true },
  async (evento) => {
    const voto = evento.data.val();
    await banco
      .ref(
        `rankings/${evento.params.eventoId}/${evento.params.categoriaId}/${evento.params.uid}`,
      )
      .set({ equipeId: voto.equipeId, perfilVotante: voto.perfilVotante });
  },
);
export const reconciliarRanking = onCall(async (requisicao) => {
  await usuario(requisicao.auth?.uid, true);
  const eventoId = chave(requisicao.data.eventoId);
  const votos = (await banco.ref(`votos/${eventoId}`).get()).val() || {};
  const atualizacoes: Record<string, unknown> = {};
  for (const [uid, categorias] of Object.entries(votos))
    for (const [categoriaId, voto] of Object.entries(
      categorias as Record<string, { equipeId: string; perfilVotante: string }>,
    ))
      atualizacoes[`rankings/${eventoId}/${categoriaId}/${uid}`] = {
        equipeId: voto.equipeId,
        perfilVotante: voto.perfilVotante,
      };
  if (Object.keys(atualizacoes).length) await banco.ref().update(atualizacoes);
  return { reconciliado: true };
});
export const administrar = onCall(async (requisicao) => {
  await usuario(requisicao.auth?.uid, true);
  const { dominio, id, registro } = requisicao.data;
  if (
    ![
      "equipes",
      "categorias",
      "predios",
      "cursos",
      "turnos",
      "eventos",
      "configuracoes",
    ].includes(dominio)
  )
    throw new HttpsError("invalid-argument", "Operação inválida.");
  chave(id);
  if (!registro || typeof registro !== "object")
    throw new HttpsError("invalid-argument", "Registro inválido.");
  if (dominio === "equipes") {
    const categoria = (
      await banco.ref(`categorias/${chave(registro.categoriaId)}`).get()
    ).val();
    const associacao = (
      await banco
        .ref(
          `configuracoes/${chave(registro.eventoId)}/associacoes/${chave(registro.predioId)}/${registro.categoriaId}`,
        )
        .get()
    ).val();
    if (
      !categoria?.ativa ||
      categoria.eventoId !== registro.eventoId ||
      !associacao ||
      typeof registro.nomeProjeto !== "string" ||
      !registro.nomeProjeto.trim() ||
      registro.nomeProjeto.length > 120 ||
      typeof registro.descricao !== "string" ||
      registro.descricao.length > 1500 ||
      typeof registro.ativa !== "boolean" ||
      typeof registro.fotoUrl !== "string" ||
      (registro.fotoUrl && !registro.fotoUrl.startsWith("https://"))
    )
      throw new HttpsError("invalid-argument", "Revise os dados da equipe.");
  }
  if (dominio === "categorias") {
    chave(registro.eventoId);
    chave(registro.cursoId);
    chave(registro.turnoId);
    const existentes = (await banco.ref("categorias").get()).val() || {};
    if (
      Object.values(existentes).some((c: unknown) => {
        const v = c as Record<string, unknown>;
        return (
          v.id !== id &&
          v.eventoId === registro.eventoId &&
          v.cursoId === registro.cursoId &&
          v.turnoId === registro.turnoId
        );
      })
    )
      throw new HttpsError("already-exists", "Categoria já cadastrada.");
  }
  if (
    dominio === "eventos" &&
    (!["planejamento", "aberto", "pausado", "encerrado"].includes(
      registro.situacao,
    ) ||
      !Number.isFinite(registro.inicioVotacao) ||
      !Number.isFinite(registro.fimVotacao) ||
      (registro.situacao !== "planejamento" &&
        registro.fimVotacao <= registro.inicioVotacao))
  )
    throw new HttpsError("invalid-argument", "Revise os horários do evento.");
  const atual = (await banco.ref(`${dominio}/${id}`).get()).val();
  await banco
    .ref()
    .update({
      [`${dominio}/${id}`]: { ...registro, id, atualizadoEm: Date.now() },
      [`auditoria/${banco.ref("auditoria").push().key}`]: {
        usuarioId: requisicao.auth!.uid,
        dominio,
        id,
        anterior: atual,
        registro,
        registradoEm: Date.now(),
      },
    });
  return { salvo: true };
});
