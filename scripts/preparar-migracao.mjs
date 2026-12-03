import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Somente transforma um backup local. Não possui SDK, rede nem credencial.
export function prepararMigracao(dados) {
  const configuracoes = dados.configuracoes || {};
  const legados = Object.keys(dados.eventos || {});
  const edicao =
    configuracoes.mostra?.edicaoId ||
    (legados.length === 1
      ? legados[0]
      : legados.length === 0
        ? "amostratec"
        : null);
  if (!edicao)
    throw Error(
      "Mais de uma edição legada: defina a edição ativa antes de preparar a migração.",
    );
  const patch = {};
  if (!configuracoes.mostra?.edicaoId)
    patch["configuracoes/mostra/edicaoId"] = edicao;
  const pares = new Map();
  for (const [id, categoria] of Object.entries(dados.categorias || {})) {
    if (categoria.eventoId !== edicao) continue;
    if (
      categoria.id !== id ||
      !dados.cursos?.[categoria.cursoId] ||
      !dados.turnos?.[categoria.turnoId]
    )
      throw Error(
        "Categoria com identificador ou relacionamento inconsistente.",
      );
    const par = `${categoria.cursoId}_${categoria.turnoId}`;
    if (pares.has(par))
      throw Error(
        "Categorias duplicadas para curso/turno: revisão humana necessária; nenhum voto foi movido.",
      );
    pares.set(par, id);
    const anterior = configuracoes[edicao]?.categoriasPorCursoTurno?.[par];
    if (anterior && anterior !== id)
      throw Error(
        "Índice existente diverge da categoria. Nenhuma sobrescrita preparada.",
      );
    if (!anterior)
      patch[`configuracoes/${edicao}/categoriasPorCursoTurno/${par}`] = id;
  }
  for (const categorias of Object.values(dados.votos?.[edicao] || {})) {
    for (const [categoriaId, voto] of Object.entries(categorias)) {
      const categoria = dados.categorias?.[categoriaId],
        equipe = dados.equipes?.[voto.equipeId];
      if (
        !categoria ||
        !equipe ||
        categoria.eventoId !== edicao ||
        equipe.eventoId !== edicao ||
        equipe.categoriaId !== categoriaId ||
        voto.categoriaId !== categoriaId ||
        !["publico", "professor"].includes(voto.perfilVotante)
      )
        throw Error(
          "Histórico inconsistente: revisão necessária antes da migração.",
        );
    }
  }
  if (!configuracoes[edicao]?.votacao && dados.eventos?.[edicao]) {
    const evento = dados.eventos[edicao];
    patch[`configuracoes/${edicao}/votacao`] = {
      situacao: "pausado",
      inicioVotacao: evento.inicioVotacao || 0,
      fimVotacao: evento.fimVotacao || 0,
      regrasConfirmadas: false,
    };
  }
  return patch;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , entrada, saida] = process.argv;
  if (!entrada || !saida)
    throw Error(
      "Uso: node scripts/preparar-migracao.mjs backups/antes.json backups/patch.json",
    );
  writeFileSync(
    saida,
    JSON.stringify(
      prepararMigracao(JSON.parse(readFileSync(entrada, "utf8"))),
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  console.log(
    "Patch aditivo preparado localmente. Revise e teste no emulador; nada foi enviado.",
  );
}
