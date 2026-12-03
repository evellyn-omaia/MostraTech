import { onValueCreated } from "firebase-functions/v2/database";
import { onCall } from "firebase-functions/v2/https";
import { banco, mostraAtual, usuario } from "./infraestrutura";
import type { ResumoRanking } from "./contratos/mostra";
interface VotoOriginal {
  equipeId: string;
  perfilVotante: "publico" | "professor";
  predioId?: string;
}
interface LoteRanking extends ResumoRanking {
  processados: Record<
    string,
    { categorias: Record<string, boolean>; predios: Record<string, boolean> }
  >;
}
// Particionamento determinístico: o mesmo eleitor sempre atualiza um dos 32 lotes.
export function loteDoUsuario(uid: string) {
  let hash = 0;
  for (const caractere of uid)
    hash = (hash * 31 + caractere.charCodeAt(0)) >>> 0;
  return String(hash % 32);
}
export async function agregar(
  edicaoId: string,
  uid: string,
  categoriaId: string,
  voto: VotoOriginal,
) {
  const lote = loteDoUsuario(uid);
  const predioId =
    voto.predioId ||
    (await banco.ref(`equipes/${voto.equipeId}/predioId`).get()).val();
  const resultado = await banco
    .ref(`agregacoes/${edicaoId}/${lote}`)
    .transaction((atual: LoteRanking | null) => {
      const dados: LoteRanking = atual || {
        revisao: 0,
        pessoas: 0,
        votos: 0,
        pessoasPorPredio: {},
        equipes: {},
        processados: {},
      };
      dados.processados ||= {};
      dados.equipes ||= {};
      dados.pessoasPorPredio ||= {};
      if (dados.processados[uid]?.categorias?.[categoriaId]) return dados;
      const pessoa = dados.processados[uid] || { categorias: {}, predios: {} };
      if (!dados.processados[uid]) dados.pessoas++;
      if (predioId && !pessoa.predios?.[predioId]) {
        pessoa.predios ||= {};
        pessoa.predios[predioId] = true;
        dados.pessoasPorPredio[predioId] =
          (dados.pessoasPorPredio[predioId] || 0) + 1;
      }
      pessoa.categorias ||= {};
      pessoa.categorias[categoriaId] = true;
      dados.processados[uid] = pessoa;
      const equipe = dados.equipes[voto.equipeId] || {
        publico: 0,
        professor: 0,
        categoriaId,
        predioId: predioId || "",
      };
      equipe[voto.perfilVotante]++;
      dados.equipes[voto.equipeId] = equipe;
      dados.votos++;
      dados.revisao++;
      return dados;
    });
  const { processados: _processados, ...resumo } =
    resultado.snapshot.val() as LoteRanking;
  // Impede que um trigger lento publique uma projeção mais antiga.
  await banco
    .ref(`resumos/${edicaoId}/${lote}`)
    .transaction((atual: ResumoRanking | null) =>
      !atual || atual.revisao <= resumo.revisao ? resumo : undefined,
    );
}
export const agregarVoto = onValueCreated(
  { ref: "/votos/{eventoId}/{uid}/{categoriaId}", retry: true },
  async (evento) => {
    await agregar(
      evento.params.eventoId,
      evento.params.uid,
      evento.params.categoriaId,
      evento.data.val(),
    );
  },
);
export const reconciliarRanking = onCall(
  { timeoutSeconds: 540 },
  async (requisicao) => {
    await usuario(requisicao.auth?.uid, true);
    const { edicaoId } = await mostraAtual();
    const votos = (await banco.ref(`votos/${edicaoId}`).get()).val() as Record<
      string,
      Record<string, VotoOriginal>
    > | null;
    // Idempotente, reaproveita os votos legados sem apagar rankings/histórico.
    const pessoas = Object.entries(votos || {});
    for (let i = 0; i < pessoas.length; i += 20)
      await Promise.all(
        pessoas.slice(i, i + 20).map(async ([uid, categorias]) => {
          for (const [categoriaId, voto] of Object.entries(categorias))
            await agregar(edicaoId, uid, categoriaId, voto);
        }),
      );
    return { reconciliado: true };
  },
);
