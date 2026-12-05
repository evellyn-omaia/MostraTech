import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { agregarVotos, classificar } from "../ranking/resultados";
import { gerarCsvExportacao, montarRelatorio, nomeArquivo, TITULO_RELATORIO } from "../ranking/exportacao";
import type { DadosExportacao, FiltrosExportacao } from "../ranking/exportacao";
import { AZUL, gerarXlsx } from "../ranking/exportarXlsx";
import { gerarPdf } from "../ranking/exportarPdf";
import type { Categoria, Equipe, Voto } from "../tipos";
const categoria = (curso: string, turno: string): Categoria => ({ id: `ed_${curso}_${turno}`, eventoId: "ed", cursoId: curso, turnoId: turno, ativa: true, obrigatoria: false });
const categorias = [categoria("mecanica", "noite"), categoria("mecanica", "tarde"), categoria("automotiva", "tarde")];
const equipe = (id: string, cat: Categoria, predioId: string, nomeProjeto = `Projeto ${id}`): Equipe =>
  ({ id, eventoId: "ed", categoriaId: cat.id, predioId, ativa: true, nomeProjeto, descricao: "", fotoUrl: "", criadoEm: 0, atualizadoEm: 0 });
const [noite, tarde, auto] = categorias;
const equipes = [equipe("a", tarde, "mecatronica", "=HYPERLINK(\"x\")"), equipe("b", tarde, "automotiva"), equipe("c", tarde, "mecatronica"),
  equipe("d", noite, "automotiva"), equipe("e", auto, "automotiva"), equipe("f", auto, "mecatronica")];
const voto = (equipeId: string, perfilVotante: "publico" | "professor", cat: Categoria) => ({ equipeId, perfilVotante, categoriaId: cat.id } as Voto);
// UIDs e e-mails dos eleitores nunca podem aparecer nos arquivos.
const registros: Record<string, Record<string, Voto>> = {
  "uid-eleitor-1": { [tarde.id]: voto("a", "publico", tarde), [auto.id]: voto("e", "publico", auto) },
  "uid-eleitor-2": { [tarde.id]: voto("b", "publico", tarde) },
  "uid-eleitor-3": { [tarde.id]: voto("a", "publico", tarde), [noite.id]: voto("d", "publico", noite) },
  // Professor que depois virou administrador: o voto mantém o perfil histórico.
  "uid-docente-promovido": { [tarde.id]: voto("b", "professor", tarde), [auto.id]: voto("f", "professor", auto) },
};
function dados(situacao: "aberto" | "encerrado" = "aberto"): DadosExportacao {
  return { categorias, equipes, resumo: agregarVotos(registros, equipes), registros,
    cursos: [{ id: "automotiva", nome: "Automotiva", ativo: true }, { id: "mecanica", nome: "Mecânica", ativo: true }],
    turnos: [{ id: "tarde", nome: "Tarde", ativo: true }, { id: "noite", nome: "Noite", ativo: true }] as DadosExportacao["turnos"],
    predios: [{ id: "mecatronica", nome: "Mecatrônica", ativo: true }, { id: "automotiva", nome: "Automotiva", ativo: true }],
    votacao: { situacao, inicioVotacao: 1, fimVotacao: Date.UTC(2030, 0, 1), regrasConfirmadas: true }, agora: Date.UTC(2026, 11, 5, 15, 30) };
}
const semFiltros: FiltrosExportacao = { predioId: "", cursoId: "", turnoId: "", modalidade: "geral" };
const pessoais = ["uid-eleitor", "uid-docente", "@"];
describe("Relatório de exportação", () => {
  it("todos os resultados: três modalidades, ordem do Dashboard, cálculos idênticos ao ranking", () => {
    const r = montarRelatorio(dados(), "todos", semFiltros);
    expect(r.titulo).toBe(TITULO_RELATORIO);
    expect(r.emissao).toBe("05/12/2026, 12:30");
    expect(r).toMatchObject({ situacao: "Aberta", parcial: true, escopo: "todos" });
    expect(r.modalidades.map((m) => m.nome)).toEqual(["Classificação geral", "Júri Popular", "Júri dos Professores"]);
    expect(r.modalidades[0].secoes.map((s) => `${s.curso} · ${s.turno}`)).toEqual(["Automotiva · Tarde", "Mecânica · Tarde", "Mecânica · Noite"]);
    expect(r.indicadores).toMatchObject({ equipes: 6, votantes: 4, votos: 7, votosPublico: 5, votosProfessor: 2, votantesPublico: 3, votantesProfessor: 1 });
    // Mecânica · Tarde geral: a=2, b=2 (empate na liderança), c=0.
    const geral = r.modalidades[0].secoes[1];
    expect(geral.linhas.map((l) => [l.projeto, l.colocacao, l.votos, l.percentual, l.empate, l.lider])).toEqual([
      ["=HYPERLINK(\"x\")", 1, 2, 0.5, true, true], ["Projeto b", 1, 2, 0.5, true, true], ["Projeto c", null, 0, 0, false, false]]);
    expect(geral.lideres).toHaveLength(2);
    // Mesmos números do classificar usado no Dashboard.
    const ref = classificar(equipes.filter((e) => e.categoriaId === tarde.id), dados().resumo, "professor");
    const prof = r.modalidades[2].secoes[1].linhas;
    expect(prof.map((l) => l.votos)).toEqual(ref.map((e) => e.votosModalidade));
    expect(prof[0]).toMatchObject({ projeto: "Projeto b", colocacao: 1, percentual: 1, empate: false });
    expect(JSON.stringify(r)).not.toMatch(new RegExp(pessoais.join("|")));
  });
  it("votação encerrada não é parcial", () => {
    expect(montarRelatorio(dados("encerrado"), "todos", semFiltros)).toMatchObject({ situacao: "Encerrada", parcial: false });
  });
  it("somente filtrados: prédio oculta linhas sem mudar a classificação; curso, turno e modalidade respeitados", () => {
    const r = montarRelatorio(dados(), "filtrados", { predioId: "automotiva", cursoId: "mecanica", turnoId: "tarde", modalidade: "publico" });
    expect(r.modalidades.map((m) => m.nome)).toEqual(["Júri Popular"]);
    expect(r.modalidades[0].secoes).toHaveLength(1);
    const s = r.modalidades[0].secoes[0];
    expect(s.linhas.map((l) => [l.projeto, l.predio, l.colocacao])).toEqual([["Projeto b", "Automotiva", 2]]);
    expect(s.linhas[0].percentual).toBeCloseTo(1 / 3, 10);
    expect(s.total).toBe(3);
    expect(r.filtros).toEqual(["Prédio: Automotiva", "Curso: Mecânica", "Turno: Tarde", "Modalidade: Júri Popular"]);
    // Indicadores do recorte (como no Dashboard): votos das equipes exibidas.
    expect(r.indicadores).toMatchObject({ equipes: 1, votos: 2, votosPublico: 1, votosProfessor: 1, votantes: 2 });
  });
  it("CSV preservado: BOM UTF-8, ponto e vírgula, vírgula decimal, proteção contra fórmulas e filtros", () => {
    const csv = gerarCsvExportacao(dados(), "todos", semFiltros);
    expect(csv.startsWith("﻿\"Prédio\";\"Curso\"")).toBe(true);
    expect(csv).toContain("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csv).toContain("\"50,00\"");
    expect(csv).not.toMatch(/\d\.\d{2}"/);
    expect(csv).not.toMatch(new RegExp(pessoais.join("|")));
    const filtrado = gerarCsvExportacao(dados(), "filtrados", { predioId: "automotiva", cursoId: "mecanica", turnoId: "tarde", modalidade: "geral" });
    const linhas = filtrado.split("\r\n");
    expect(linhas).toHaveLength(2);
    expect(linhas[1]).toContain("\"Projeto b\"");
    // Público 1 (2º, 33,33%), professores 1 (1º, 100,00%), geral 2 (1º, 50,00%): classificação da categoria completa.
    expect(linhas[1]).toContain("\"1\";\"2\";\"33,33\";\"1\";\"1\";\"100,00\";\"2\";\"1\";\"50,00\"");
    expect(nomeArquivo("todos", "csv")).toBe("amostratec-resultados.csv");
    expect(nomeArquivo("filtrados", "xlsx")).toBe("amostratec-resultados-filtrados.xlsx");
  });
});
describe("Arquivo XLSX", () => {
  it("quatro abas formatadas: cabeçalho institucional, filtros, linha congelada, larguras e percentuais", async () => {
    const buffer = await gerarXlsx(montarRelatorio(dados(), "todos", semFiltros));
    const livro = new ExcelJS.Workbook();
    await livro.xlsx.load(buffer);
    expect(livro.worksheets.map((a) => a.name)).toEqual(["Resumo geral", "Classificação geral", "Júri Popular", "Júri dos Professores"]);
    const aba = livro.getWorksheet("Classificação geral")!;
    expect(aba.getRow(1).values).toEqual([undefined, "Prédio", "Curso", "Turno", "Colocação", "Nome do projeto", "Quantidade de votos", "Percentual", "Empate"]);
    const titulo = aba.getCell("A1");
    expect((titulo.fill as ExcelJS.FillPattern).fgColor?.argb).toBe(AZUL);
    expect(titulo.font?.bold).toBe(true);
    expect(aba.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(aba.autoFilter).toBeTruthy();
    expect(aba.getColumn(5).width).toBeGreaterThanOrEqual("Nome do projeto".length + 2);
    // Fórmula nunca é interpretada: o nome do projeto é texto.
    const projeto = aba.getRow(4).getCell(5);
    expect(projeto.value).toBe("=HYPERLINK(\"x\")");
    expect(projeto.type).toBe(ExcelJS.ValueType.String);
    expect(aba.getRow(4).getCell(7)).toMatchObject({ value: 0.5, numFmt: "0.00%" });
    expect(aba.getRow(4).getCell(8).value).toBe("Empate");
    expect(aba.getRow(4).getCell(5).font?.bold).toBe(true);
    expect(aba.getRow(6).getCell(4).value).toBe("Sem votos");
    const resumo = livro.getWorksheet("Resumo geral")!;
    const textos: string[] = [];
    resumo.eachRow((l) => l.eachCell((c) => textos.push(String(c.value))));
    expect(textos).toContain(TITULO_RELATORIO);
    expect(textos.join(" ")).toContain("relatório parcial");
    expect(textos.join(" ")).not.toMatch(new RegExp(pessoais.join("|")));
  });
  it("somente filtrados: resumo e a modalidade escolhida", async () => {
    const buffer = await gerarXlsx(montarRelatorio(dados(), "filtrados", { ...semFiltros, modalidade: "professor" }));
    const livro = new ExcelJS.Workbook();
    await livro.xlsx.load(buffer);
    expect(livro.worksheets.map((a) => a.name)).toEqual(["Resumo geral", "Júri dos Professores"]);
  });
});
describe("Arquivo PDF", () => {
  // jsPDF grava o texto das fontes padrão em WinAnsi (windows-1252), que inclui acentos e o travessão.
  const texto = (b: ArrayBuffer) => new TextDecoder("windows-1252").decode(new Uint8Array(b));
  it("PDF válido com título, indicadores, seções por curso e turno e marcação de parcial", async () => {
    const pdf = texto(await gerarPdf(montarRelatorio(dados(), "todos", semFiltros)));
    expect(pdf.startsWith("%PDF-")).toBe(true);
    expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
    for (const t of [TITULO_RELATORIO, "RELATÓRIO PARCIAL", "Total de votantes", "Votos do público", "Votos dos professores",
      "Classificação geral", "Júri Popular", "Júri dos Professores", "Mecânica · Tarde", "Automotiva · Tarde", "Empate", "1º", "SENAI"])
      expect(pdf).toContain(t);
    expect(pdf).not.toMatch(new RegExp(pessoais.join("|")));
  });
  it("encerrada: sem aviso de parcial; muitos projetos ocupam várias páginas numeradas", async () => {
    const muitas = Array.from({ length: 70 }, (_, i) => equipe(`m${i}`, tarde, "mecatronica"));
    const d = { ...dados("encerrado"), equipes: [...equipes, ...muitas] };
    const pdf = texto(await gerarPdf(montarRelatorio(d, "todos", semFiltros)));
    expect(pdf).not.toContain("RELATÓRIO PARCIAL");
    const paginas = Number(pdf.match(/Página 1 de (\d+)/)?.[1]);
    expect(paginas).toBeGreaterThan(3);
    expect(pdf).toContain(`Página ${paginas} de ${paginas}`);
  });
});
