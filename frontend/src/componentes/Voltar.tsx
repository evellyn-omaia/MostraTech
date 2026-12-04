import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

type Props = { destino: string } & (
  { to: string; acao?: never } | { to?: never; acao: () => void }
);

export function Voltar({ destino, to, acao }: Props) {
  const conteudo = <><ArrowLeft size={17} aria-hidden="true" /> Voltar</>;
  return <nav className="navegacao-voltar" aria-label="Etapa anterior">
    {to !== undefined
      ? <Link className="voltar" to={to} title={`Voltar para ${destino}`}>{conteudo}</Link>
      : <button className="voltar" onClick={acao} title={`Voltar para ${destino}`}>{conteudo}</button>}
  </nav>;
}
