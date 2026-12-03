import { lazy, Suspense, useState } from "react";
import { useMostra } from "../organizacao/Mostra";
import { Aviso, Modal } from "../componentes/Interface";
import { executar, mensagem } from "../servicos/dados";
export { enderecoPublico } from "./enderecoPublico";
const CodigosPredios = lazy(() => import("./CodigosPredios"));
export default function Organizacao() {
  const mostra = useMostra();
  const [aviso, definirAviso] = useState("");
  const [erro, definirErro] = useState(false);
  const [salvando, definirSalvando] = useState<string | null>(null);
  const [codigos, definirCodigos] = useState(false);
  async function associar(
    cursoId: string,
    turnoId: string,
    predioId: string,
    associado: boolean,
  ) {
    definirSalvando(`${predioId}_${cursoId}_${turnoId}`);
    definirAviso("Salvando associação…");
    definirErro(false);
    try {
      await executar("administrar", {
        operacao: "associarCurso",
        cursoId,
        turnoId,
        predioId,
        associado,
      });
      definirAviso("Associação salva.");
    } catch (erro) {
      definirErro(true);
      definirAviso(mensagem(erro));
    } finally {
      definirSalvando(null);
    }
  }
  return (
    <>
      <div className="linha-titulo">
        <h1>Organização</h1>
        <button className="secundario" onClick={() => definirCodigos(true)}>
          QR Codes dos prédios
        </button>
      </div>
      <p className="contexto">
        Marque os turnos em que cada curso apresentará projetos em cada prédio.
        As seleções são salvas automaticamente.
      </p>
      <p className="contexto">
        Organize a participação antes do primeiro voto. O banco protege as
        associações após o início da votação.
      </p>
      {mostra.configuracaoConfirmada === false &&
        !mostra.organizacaoCarregando && (
          <Aviso>
            Conferindo a conexão. As associações exibidas podem estar
            desatualizadas.
          </Aviso>
        )}
      {aviso && <Aviso erro={erro}>{aviso}</Aviso>}
      <div className="organizacao-predios" aria-busy={!!salvando}>
        {mostra.organizacaoCarregando && (
          <div className="skeleton" role="status">
            Carregando organização…
          </div>
        )}
        {[...mostra.predios]
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((predio) => (
            <section className="painel predio-organizacao" key={predio.id}>
              <h2>Prédio {predio.nome.replace(/^Prédio\s+/, "")}</h2>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Curso</th>
                    <th scope="col">Tarde</th>
                    <th scope="col">Noite</th>
                  </tr>
                </thead>
                <tbody>
                  {mostra.cursos.map((curso) => (
                    <tr key={curso.id}>
                      <th scope="row">{curso.nome}</th>
                      {["tarde", "noite"].map((turno) => {
                        const categoria = mostra.categorias.find(
                          (c) => c.cursoId === curso.id && c.turnoId === turno,
                        );
                        const chave = `${predio.id}_${curso.id}_${turno}`;
                        return (
                          <td key={turno}>
                            <label className="selecao-turno">
                              <input
                                type="checkbox"
                                aria-label={`${predio.nome.replace(/^Prédio\s+/, "")} · ${curso.nome} · ${turno === "tarde" ? "Tarde" : "Noite"}`}
                                checked={
                                  !!categoria &&
                                  !!mostra.configuracao.associacoes?.[
                                    predio.id
                                  ]?.[categoria.id]
                                }
                                disabled={
                                  !!salvando ||
                                  mostra.organizacaoCarregando ||
                                  mostra.votacao.situacao === "aberto" ||
                                  mostra.configuracaoConfirmada === false ||
                                  !mostra.turnos.some((t) => t.id === turno)
                                }
                                onChange={(e) =>
                                  associar(
                                    curso.id,
                                    turno,
                                    predio.id,
                                    e.target.checked,
                                  )
                                }
                              />
                              <span className="somente-leitor">
                                {salvando === chave
                                  ? "Salvando"
                                  : "Participação"}
                              </span>
                            </label>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
      </div>
      {!mostra.organizacaoCarregando && !mostra.predios.length && (
        <Aviso>Os prédios básicos ainda não estão disponíveis.</Aviso>
      )}
      {codigos && (
        <Modal
          titulo="QR Codes dos prédios"
          fechar={() => definirCodigos(false)}
        >
          <Suspense fallback={<p role="status">Preparando QR Codes…</p>}>
            <CodigosPredios />
          </Suspense>
        </Modal>
      )}
    </>
  );
}
