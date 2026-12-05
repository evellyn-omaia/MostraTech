// Relatório em PDF gerado no navegador (jsPDF + AutoTable, MIT), carregado sob demanda.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { Relatorio, SecaoCategoria } from "./exportacao";
const AZUL: [number, number, number] = [0, 52, 120], AZUL_MEDIO: [number, number, number] = [0, 85, 231];
const AZUL_CLARO: [number, number, number] = [232, 242, 255], TEXTO: [number, number, number] = [16, 36, 64];
const CINZA: [number, number, number] = [100, 116, 139], VERDE: [number, number, number] = [23, 97, 63];
const LARANJA: [number, number, number] = [138, 75, 0], LARANJA_CLARO: [number, number, number] = [255, 247, 237];
const MARGEM = 14, TOPO = 30, RODAPE = 16;
type Documento = jsPDF & { lastAutoTable?: { finalY: number } };
const porcentagem = (v: number) => `${(v * 100).toFixed(1).replace(".", ",")}%`;
// logo: PNG (data URL) do SVG oficial em /public/marca, quando existir; sem ele, o nome SENAI em texto.
export async function gerarPdf(r: Relatorio, logo?: { dados: string; largura: number; altura: number } | null): Promise<ArrayBuffer> {
  const doc: Documento = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const largura = doc.internal.pageSize.getWidth(), altura = doc.internal.pageSize.getHeight();
  const util = altura - RODAPE;
  doc.setProperties({ title: r.titulo, subject: "Resultados da Mostra Técnica", creator: "MostraTech" });
  // Faixa institucional em todas as páginas.
  function faixa() {
    doc.setFillColor(...AZUL); doc.rect(0, 0, largura, 20, "F");
    if (logo) {
      const h = 11, w = Math.min(40, (logo.largura / logo.altura) * h);
      doc.setFillColor(255, 255, 255); doc.roundedRect(MARGEM - 2, 4.5, w + 4, h, 1.5, 1.5, "F");
      doc.addImage(logo.dados, "PNG", MARGEM, 4.5, w, h);
    } else {
      doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.setTextColor(255, 255, 255);
      doc.text("SENAI", MARGEM, 13);
    }
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(255, 255, 255);
    doc.text("AmostraTec · Mostra Técnica do SENAI", largura - MARGEM, 12.5, { align: "right" });
  }
  faixa();
  let y = TOPO;
  doc.setTextColor(...TEXTO); doc.setFont("helvetica", "bold"); doc.setFontSize(17);
  doc.text(r.titulo, MARGEM, y); y += 7;
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(...CINZA);
  doc.text(`Emitido em ${r.emissao} (horário de Brasília) · Situação da votação: ${r.situacao}`, MARGEM, y); y += 5;
  doc.text(doc.splitTextToSize(`Resultados: ${r.filtros.join(" · ")}`, largura - 2 * MARGEM), MARGEM, y); y += 6;
  if (r.parcial) {
    doc.setFillColor(...LARANJA_CLARO); doc.setDrawColor(...LARANJA); doc.roundedRect(MARGEM, y, largura - 2 * MARGEM, 10, 2, 2, "FD");
    doc.setTextColor(...LARANJA); doc.setFont("helvetica", "bold"); doc.setFontSize(10);
    doc.text("RELATÓRIO PARCIAL — a votação ainda não foi encerrada; os resultados podem mudar.", MARGEM + 4, y + 6.4);
    y += 15;
  }
  // Indicadores
  const ind = r.indicadores;
  autoTable(doc, {
    startY: y, margin: { left: MARGEM, right: MARGEM, top: TOPO, bottom: RODAPE }, theme: "grid",
    head: [["Total de votantes", "Total de votos", "Votos do público", "Votos dos professores"]],
    body: [[ind.votantes, ind.votos, ind.votosPublico, ind.votosProfessor]],
    styles: { halign: "center", fontSize: 10, textColor: TEXTO, lineColor: [210, 220, 239] },
    headStyles: { fillColor: AZUL, textColor: 255, fontStyle: "bold" },
    bodyStyles: { fontSize: 14, fontStyle: "bold" },
    didDrawPage: () => faixa(),
  });
  y = (doc.lastAutoTable?.finalY ?? y) + 4;
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...CINZA);
  doc.text(`Equipes: ${ind.equipes} · Visitantes votantes: ${ind.votantesPublico} · Professores votantes: ${ind.votantesProfessor} · Contagem simples, sem pesos.`, MARGEM, y);
  y += 8;
  // Altura estimada para manter título e tabela juntos (tabelas curtas não são partidas entre páginas).
  const alturaTabela = (s: SecaoCategoria) => 9 + 7.5 * (s.linhas.length + 1);
  for (const [i, m] of r.modalidades.entries()) {
    if (i > 0 || y > util - 40) { doc.addPage(); faixa(); y = TOPO; }
    doc.setFillColor(...AZUL_MEDIO); doc.rect(MARGEM, y - 5, 2, 7, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.setTextColor(...AZUL);
    doc.text(m.nome, MARGEM + 5, y); y += 6;
    if (!m.secoes.length) { doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(...CINZA); doc.text("Nenhum projeto neste recorte.", MARGEM, y); y += 8; }
    for (const s of m.secoes) {
      const necessaria = alturaTabela(s);
      if (y + Math.min(necessaria, 40) > util || (necessaria <= util - TOPO && y + necessaria > util)) { doc.addPage(); faixa(); y = TOPO; }
      doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...TEXTO);
      doc.text(`${s.curso} · ${s.turno}`, MARGEM, y);
      doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...CINZA);
      const lider = s.lideres.length > 1 ? `Empate na liderança: ${s.lideres.join(", ")}` : s.lideres.length ? `Líder: ${s.lideres[0]}` : "Aguardando votos";
      doc.text(`${s.total} votos · ${lider}`, largura - MARGEM, y, { align: "right", maxWidth: 110 });
      autoTable(doc, {
        startY: y + 2.5, margin: { left: MARGEM, right: MARGEM, top: TOPO, bottom: RODAPE }, theme: "striped",
        head: [["Colocação", "Nome do projeto", "Prédio", "Votos", "Percentual", "Empate"]],
        body: s.linhas.map((l) => [l.colocacao ? `${l.colocacao}º` : "Sem votos", l.projeto, l.predio, l.votos, porcentagem(l.percentual), l.empate ? "Empate" : ""]),
        styles: { fontSize: 9, textColor: TEXTO, cellPadding: 1.8, overflow: "linebreak" },
        headStyles: { fillColor: AZUL, textColor: 255, fontStyle: "bold" },
        alternateRowStyles: { fillColor: [248, 251, 255] },
        columnStyles: { 0: { cellWidth: 22, halign: "center" }, 2: { cellWidth: 30 }, 3: { cellWidth: 16, halign: "right" }, 4: { cellWidth: 22, halign: "right" }, 5: { cellWidth: 18, halign: "center" } },
        // Nenhuma linha é dividida entre páginas e o cabeçalho se repete quando a tabela continua.
        rowPageBreak: "avoid", showHead: "everyPage",
        didParseCell: (c) => {
          if (c.section === "body" && s.linhas[c.row.index]?.lider) {
            c.cell.styles.fillColor = AZUL_CLARO; c.cell.styles.fontStyle = "bold"; c.cell.styles.textColor = VERDE;
          }
        },
        didDrawPage: () => faixa(),
      });
      y = (doc.lastAutoTable?.finalY ?? y) + 9;
    }
  }
  // Rodapé com numeração final.
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    doc.setDrawColor(210, 220, 239); doc.line(MARGEM, altura - 11, largura - MARGEM, altura - 11);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...CINZA);
    doc.text(`MostraTech · ${r.titulo}${r.parcial ? " · parcial" : ""} · emitido em ${r.emissao}`, MARGEM, altura - 6.5);
    doc.text(`Página ${p} de ${paginas}`, largura - MARGEM, altura - 6.5, { align: "right" });
  }
  return doc.output("arraybuffer");
}
