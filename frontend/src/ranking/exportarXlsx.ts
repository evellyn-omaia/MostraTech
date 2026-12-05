// Planilha XLSX gerada no navegador (ExcelJS, MIT), carregada sob demanda.
import ExcelJS from "exceljs";
import type { LinhaResultado, Relatorio } from "./exportacao";
// Cores institucionais da interface.
export const AZUL = "FF003478", AZUL_CLARO = "FFE8F2FF", BORDA = "FFD2DCEF", VERDE = "FF17613F";
const COLUNAS = ["Prédio", "Curso", "Turno", "Colocação", "Nome do projeto", "Quantidade de votos", "Percentual", "Empate"];
const NOMES_ABA = { geral: "Classificação geral", publico: "Júri Popular", professor: "Júri dos Professores" } as const;
function cabecalho(linha: ExcelJS.Row) {
  linha.font = { bold: true, color: { argb: "FFFFFFFF" } };
  linha.alignment = { vertical: "middle", wrapText: true };
  linha.height = 22;
  linha.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
    c.border = { bottom: { style: "thin", color: { argb: AZUL } } };
  });
}
// Largura automática pelo maior conteúdo de cada coluna (limitada para não esticar demais).
function ajustarLarguras(aba: ExcelJS.Worksheet, minimo = 8, maximo = 60) {
  aba.columns.forEach((coluna) => {
    let maior = minimo;
    coluna.eachCell?.({ includeEmpty: false }, (c) => {
      const valor = c.value;
      const texto = typeof valor === "number" && c.numFmt?.includes("%") ? `${(valor * 100).toFixed(2)}%` : String(valor ?? "");
      maior = Math.max(maior, ...texto.split("\n").map((t) => t.length + 2));
    });
    coluna.width = Math.min(maior, maximo);
  });
}
function linhaDados(l: LinhaResultado) {
  return [l.predio, l.curso, l.turno, l.colocacao ?? "Sem votos", l.projeto, l.votos, l.percentual, l.empate ? "Empate" : ""];
}
export async function gerarXlsx(r: Relatorio): Promise<ArrayBuffer> {
  const livro = new ExcelJS.Workbook();
  livro.creator = "MostraTech";
  livro.title = r.titulo;
  livro.created = new Date();
  // 1. Resumo geral
  const resumo = livro.addWorksheet("Resumo geral", { properties: { tabColor: { argb: AZUL } } });
  resumo.addRow([r.titulo]).font = { bold: true, size: 16, color: { argb: AZUL } };
  resumo.addRow([`Emitido em ${r.emissao} (horário de Brasília)`]);
  const situacao = resumo.addRow([`Situação da votação: ${r.situacao}${r.parcial ? " — relatório parcial (votação não encerrada)" : ""}`]);
  if (r.parcial) situacao.font = { bold: true, color: { argb: "FF8A4B00" } };
  resumo.addRow([`Resultados: ${r.filtros.join(" · ")}`]);
  resumo.addRow(["Contagem simples, sem pesos. Cada modalidade considera o perfil registrado no voto."]);
  resumo.addRow([]);
  cabecalho(resumo.addRow(["Indicador", "Valor"]));
  for (const [nome, valor] of [
    ["Equipes", r.indicadores.equipes], ["Total de votantes", r.indicadores.votantes], ["Total de votos", r.indicadores.votos],
    ["Votos do público", r.indicadores.votosPublico], ["Votos dos professores", r.indicadores.votosProfessor],
    ["Visitantes votantes", r.indicadores.votantesPublico], ["Professores votantes", r.indicadores.votantesProfessor],
  ] as const) resumo.addRow([nome, valor]);
  resumo.addRow([]);
  const base = r.modalidades[0];
  resumo.addRow([`Líderes por curso e turno — ${base?.nome || ""}`]).font = { bold: true, color: { argb: AZUL } };
  const inicioTabela = resumo.rowCount + 1;
  cabecalho(resumo.addRow(["Curso", "Turno", "Projetos", "Total de votos", "Líder(es)", "Empate"]));
  for (const s of base?.secoes || [])
    resumo.addRow([s.curso, s.turno, s.projetos, s.total, s.lideres.join(", ") || "Sem votos", s.lideres.length > 1 ? "Empate" : ""]);
  resumo.autoFilter = { from: { row: inicioTabela, column: 1 }, to: { row: Math.max(inicioTabela, resumo.rowCount), column: 6 } };
  ajustarLarguras(resumo, 10, 48);
  // As linhas de título ocupam só a coluna A e não devem defini-la: largura pelo conteúdo das tabelas.
  let primeira = 12;
  resumo.eachRow((linha, n) => { if (n >= 7) primeira = Math.max(primeira, String(linha.getCell(1).value ?? "").length + 2); });
  resumo.getColumn(1).width = Math.min(primeira, 40);
  // 2–4. Classificações (todas as modalidades, ou somente a filtrada)
  for (const m of r.modalidades) {
    const aba = livro.addWorksheet(NOMES_ABA[m.id], { views: [{ state: "frozen", ySplit: 1 }] });
    cabecalho(aba.addRow(COLUNAS));
    for (const s of m.secoes)
      for (const l of s.linhas) {
        const linha = aba.addRow(linhaDados(l));
        linha.getCell(7).numFmt = "0.00%";
        linha.eachCell({ includeEmpty: true }, (c) => { c.border = { bottom: { style: "hair", color: { argb: BORDA } } }; });
        if (l.lider) linha.eachCell({ includeEmpty: true }, (c) => {
          c.font = { bold: true, color: { argb: VERDE } };
          c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL_CLARO } };
        });
      }
    aba.getColumn(4).alignment = { horizontal: "center" };
    aba.getColumn(6).alignment = { horizontal: "right" };
    aba.getColumn(7).alignment = { horizontal: "right" };
    aba.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, aba.rowCount), column: COLUNAS.length } };
    ajustarLarguras(aba);
  }
  return (await livro.xlsx.writeBuffer()) as ArrayBuffer;
}
