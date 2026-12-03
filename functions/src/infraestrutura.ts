import { initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { HttpsError } from "firebase-functions/v2/https";
import { configuracaoVotacao, resolverEdicao } from "./contratos/mostra";
import type {
  ConfiguracaoMostra,
  ConfiguracaoVotacao,
} from "./contratos/mostra";
initializeApp();
export const banco = getDatabase();
export function chave(valor: unknown): string {
  if (typeof valor !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(valor))
    throw new HttpsError("invalid-argument", "Identificador inválido.");
  return valor;
}
export function objeto(valor: unknown): Record<string, unknown> {
  if (!valor || typeof valor !== "object" || Array.isArray(valor))
    throw new HttpsError("invalid-argument", "Dados inválidos.");
  return valor as Record<string, unknown>;
}
export async function usuario(uid?: string, administrador = false) {
  if (!uid) throw new HttpsError("unauthenticated", "Entre novamente.");
  const registro = (await banco.ref(`usuarios/${uid}`).get()).val() as {
    ativo: boolean;
    perfil: string;
  } | null;
  if (
    !registro?.ativo ||
    !["publico", "professor", "administrador"].includes(registro.perfil) ||
    (administrador && registro.perfil !== "administrador")
  )
    throw new HttpsError("permission-denied", "Acesso não autorizado.");
  return registro;
}
export async function mostraAtual() {
  const [interna, legados] = await Promise.all([
    banco.ref("configuracoes/mostra").get(),
    banco.ref("eventos").get(),
  ]);
  let edicaoId: string;
  try {
    edicaoId = resolverEdicao(interna.val(), legados.val());
  } catch {
    throw new HttpsError(
      "failed-precondition",
      "A edição interna precisa ser reconciliada pela organização.",
    );
  }
  chave(edicaoId);
  const configuracao = (
    await banco.ref(`configuracoes/${edicaoId}`).get()
  ).val() as ConfiguracaoMostra | null;
  const legado = legados.val()?.[edicaoId] as ConfiguracaoVotacao | undefined;
  return {
    edicaoId,
    configuracao: configuracao || {},
    votacao: configuracaoVotacao(configuracao, legado),
  };
}
export async function auditar(
  uid: string,
  acao: string,
  id: string,
  anterior: unknown,
  registro: unknown,
) {
  await banco
    .ref("auditoria")
    .push({
      usuarioId: uid,
      acao,
      id,
      anterior: anterior ?? null,
      registro: registro ?? null,
      registradoEm: Date.now(),
    });
}
