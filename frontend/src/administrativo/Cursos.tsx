import { lazy, Suspense, useState } from "react";
import { useMostra } from "../organizacao/Mostra";
import { Aviso, Modal } from "../componentes/Interface";
import { executar, mensagem } from "../servicos/dados";
const CodigosPredios = lazy(() => import("./CodigosPredios"));
export default function Organizacao() {
  const mostra = useMostra();
  const [aviso, definirAviso] = useState("");
  const [erro, definirErro] = useState(false);
  const [salvando, definirSalvando] = useState<string | null>(null);
  const [codigos, definirCodigos] = useState(false);
  const [confirmacao, definirConfirmacao] = useState<{
    cursoId: string;
    turnoId: string;
    predioId: string;
    rotulo: string;
    equipes: number;
  } | null>(null);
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
      definirAviso(
        associado
          ? "Associação ativada. Os projetos ativos já podem receber votos."
          : "Associação desativada. Os votos já registrados foram preservados.",
      );
    } catch (erro) {
      definirErro(true);
      definirAviso(
        `Não foi possível ${associado ? "ativar" : "desativar"} a associação: ${mensagem(erro)}`,
      );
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
        Configure em quais prédios e turnos cada curso participará. As
        alterações são salvas automaticamente e preservam os votos já
        registrados.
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
                                  mostra.configuracaoConfirmada === false ||
                                  !mostra.turnos.some((t) => t.id === turno)
                                }
                                onChange={(e) => {
                                  const equipes = categoria
                                    ? mostra.equipes.filter(
                                        (x) =>
                                          x.predioId === predio.id &&
                                          x.categoriaId === categoria.id,
                                      ).length
                                    : 0;
                                  // Votos sempre pertencem a equipes cadastradas: havendo equipes, pede confirmação.
                                  if (!e.target.checked && equipes)
                                    definirConfirmacao({
                                      cursoId: curso.id,
                                      turnoId: turno,
                                      predioId: predio.id,
                                      rotulo: `${curso.nome} · ${turno === "tarde" ? "Tarde" : "Noite"} · Prédio ${predio.nome.replace(/^Prédio\s+/, "")}`,
                                      equipes,
                                    });
                                  else
                                    associar(
                                      curso.id,
                                      turno,
                                      predio.id,
                                      e.target.checked,
                                    );
                                }}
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
      {confirmacao && (
        <Modal
          titulo="Desativar associação"
          fechar={() => definirConfirmacao(null)}
        >
          <p>
            <strong>{confirmacao.rotulo}</strong> possui {confirmacao.equipes}{" "}
            {confirmacao.equipes === 1
              ? "equipe cadastrada"
              : "equipes cadastradas"}
            .
          </p>
          <p>
            Nenhuma equipe, fotografia ou voto será excluído. Os votos já
            registrados e a classificação continuam no ranking; apenas novos
            votos nessas equipes ficam bloqueados até a associação ser marcada
            novamente.
          </p>
          <div className="acoes-modal">
            <button
              className="secundario"
              onClick={() => definirConfirmacao(null)}
            >
              Cancelar
            </button>
            <button
              className="destrutivo"
              onClick={() => {
                const { cursoId, turnoId, predioId } = confirmacao;
                definirConfirmacao(null);
                void associar(cursoId, turnoId, predioId, false);
              }}
            >
              Desativar associação
            </button>
          </div>
        </Modal>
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
