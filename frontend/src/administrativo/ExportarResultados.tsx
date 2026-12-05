import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText, Sheet } from "lucide-react";
import { Aviso } from "../componentes/Interface";
import { baixarArquivo, gerarCsvExportacao, montarRelatorio, nomeArquivo } from "../ranking/exportacao";
import type { DadosExportacao, EscopoExportacao, FiltrosExportacao } from "../ranking/exportacao";
// Mesmo critério do componente Marca: o SVG oficial só é usado se tiver sido incluído no projeto.
const logoOficial = Object.keys(import.meta.glob("/public/marca/senai-oficial.svg")).length > 0;
async function carregarLogo() {
  if (!logoOficial) return null;
  try {
    const imagem = new Image();
    imagem.src = "/marca/senai-oficial.svg";
    await imagem.decode();
    const escala = 4, canvas = document.createElement("canvas");
    canvas.width = (imagem.naturalWidth || 200) * escala; canvas.height = (imagem.naturalHeight || 60) * escala;
    canvas.getContext("2d")?.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    return { dados: canvas.toDataURL("image/png"), largura: canvas.width, altura: canvas.height };
  } catch { return null; }
}
type Formato = "xlsx" | "pdf" | "csv";
const formatos: { id: Formato; rotulo: string; Icone: typeof FileText }[] = [
  { id: "xlsx", rotulo: "Exportar Excel (.xlsx)", Icone: FileSpreadsheet },
  { id: "pdf", rotulo: "Exportar PDF (.pdf)", Icone: FileText },
  { id: "csv", rotulo: "Exportar CSV (.csv)", Icone: Sheet },
];
export default function ExportarResultados({ dados, filtros, desabilitado }: {
  dados: () => DadosExportacao; filtros: FiltrosExportacao; desabilitado: boolean;
}) {
  const [aberto, definirAberto] = useState(false);
  const [escopo, definirEscopo] = useState<EscopoExportacao>("todos");
  const [gerando, definirGerando] = useState<Formato | null>(null);
  const [erro, definirErro] = useState("");
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!raiz.current?.contains(e.target as Node)) definirAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") definirAberto(false); };
    document.addEventListener("pointerdown", fora); document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", tecla); };
  }, [aberto]);
  const filtrosAtivos = !!(filtros.predioId || filtros.cursoId || filtros.turnoId || filtros.modalidade !== "geral");
  async function exportar(formato: Formato) {
    if (gerando) return;
    definirGerando(formato); definirErro("");
    try {
      const d = dados();
      if (formato === "csv") baixarArquivo(gerarCsvExportacao(d, escopo, filtros), "text/csv;charset=utf-8", nomeArquivo(escopo, "csv"));
      else {
        const relatorio = montarRelatorio(d, escopo, filtros);
        // Bibliotecas carregadas só quando usadas: não pesam no carregamento inicial.
        if (formato === "xlsx") {
          const { gerarXlsx } = await import("../ranking/exportarXlsx");
          baixarArquivo(await gerarXlsx(relatorio), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", nomeArquivo(escopo, "xlsx"));
        } else {
          const [{ gerarPdf }, logo] = await Promise.all([import("../ranking/exportarPdf"), carregarLogo()]);
          baixarArquivo(await gerarPdf(relatorio, logo), "application/pdf", nomeArquivo(escopo, "pdf"));
        }
      }
      definirAberto(false);
    } catch {
      definirErro(formato === "csv" ? "Não foi possível gerar o CSV." : "Não foi possível gerar o arquivo. Verifique a conexão (o gerador é carregado sob demanda) e tente novamente.");
    } finally { definirGerando(null); }
  }
  return <div className="exportacao" ref={raiz}>
    <button disabled={desabilitado} aria-haspopup="true" aria-expanded={aberto} aria-controls="menu-exportacao"
      onClick={() => { definirErro(""); definirAberto((a) => !a); }}>
      <Download size={17} /> Exportar resultados <ChevronDown size={16} aria-hidden="true" />
    </button>
    {aberto && <div className="menu-exportacao" id="menu-exportacao" role="group" aria-label="Opções de exportação">
      <fieldset>
        <legend>Resultados</legend>
        <label><input type="radio" name="escopo-exportacao" checked={escopo === "todos"} onChange={() => definirEscopo("todos")} /> Exportar todos os resultados</label>
        <label><input type="radio" name="escopo-exportacao" checked={escopo === "filtrados"} onChange={() => definirEscopo("filtrados")} /> Exportar somente os resultados filtrados</label>
        {escopo === "filtrados" && !filtrosAtivos && <small>Nenhum filtro ativo: prédio, curso e turno incluem todos; modalidade Classificação geral.</small>}
      </fieldset>
      {formatos.map(({ id, rotulo, Icone }) => <button key={id} className="opcao-exportacao" disabled={!!gerando} onClick={() => exportar(id)}>
        <Icone size={18} aria-hidden="true" /> {gerando === id ? "Gerando…" : rotulo}
      </button>)}
      {erro && <Aviso erro>{erro}</Aviso>}
    </div>}
  </div>;
}
