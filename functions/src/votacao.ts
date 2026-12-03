import { HttpsError, onCall } from "firebase-functions/v2/https";
import { banco, chave, mostraAtual, objeto, usuario } from "./infraestrutura";
import { votacaoAberta } from "./contratos/mostra";
export const registrarVoto = onCall(async (requisicao) => {
  const perfil = await usuario(requisicao.auth?.uid);
  if (perfil.perfil === "administrador")
    throw new HttpsError(
      "permission-denied",
      "Administradores não participam da votação.",
    );
  const dados = objeto(requisicao.data);
  const categoriaId = chave(dados.categoriaId);
  const equipeId = chave(dados.equipeId);
  const { edicaoId, configuracao, votacao } = await mostraAtual();
  if (dados.eventoId !== undefined && dados.eventoId !== edicaoId)
    throw new HttpsError("invalid-argument", "Edição incompatível.");
  const uid = requisicao.auth!.uid;
  const destino = banco.ref(`votos/${edicaoId}/${uid}/${categoriaId}`);
  const anterior = (await destino.get()).val();
  if (anterior) {
    if (anterior.equipeId === equipeId) return { confirmado: true };
    throw new HttpsError("already-exists", "Você já votou nesta categoria.");
  }
  if (!votacaoAberta(votacao, Date.now()))
    throw new HttpsError("failed-precondition", "A votação não está aberta.");
  const [categoria, equipe] = await Promise.all([
    banco.ref(`categorias/${categoriaId}`).get(),
    banco.ref(`equipes/${equipeId}`).get(),
  ]);
  const c = categoria.val(),
    e = equipe.val();
  if (
    !c?.ativa ||
    c.eventoId !== edicaoId ||
    !e?.ativa ||
    e.eventoId !== edicaoId ||
    e.categoriaId !== categoriaId ||
    !configuracao.associacoes?.[e.predioId]?.[categoriaId]
  )
    throw new HttpsError(
      "failed-precondition",
      "Projeto indisponível para votação.",
    );
  const voto = {
    eventoId: edicaoId,
    usuarioId: uid,
    categoriaId,
    equipeId,
    predioId: e.predioId,
    perfilVotante: perfil.perfil,
    registradoEm: Date.now(),
  };
  const resultado = await destino.transaction((atual) =>
    atual === null && votacaoAberta(votacao, Date.now()) ? voto : undefined,
  );
  if (!resultado.committed && !resultado.snapshot.exists())
    throw new HttpsError(
      "failed-precondition",
      "O período de votação foi encerrado.",
    );
  if (!resultado.committed && resultado.snapshot.val()?.equipeId !== equipeId)
    throw new HttpsError("already-exists", "Você já votou nesta categoria.");
  return { confirmado: true };
});
