import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useMostra } from "../organizacao/Mostra";
import { Aviso } from "../componentes/Interface";
import { enderecoPublico } from "./enderecoPublico";
function CodigoPredio({ predio, nome }: { predio: string; nome: string }) {
  const [imagem, definirImagem] = useState("");
  const [falha, definirFalha] = useState(false);
  const url = enderecoPublico(
    import.meta.env.VITE_PUBLIC_APP_URL || "https://mostratec-d6243.web.app",
    predio,
  );
  useEffect(() => {
    let vigente = true;
    definirFalha(false);
    if (!url) return;
    QRCode.toDataURL(url, { width: 256, margin: 3, errorCorrectionLevel: "M" })
      .then((valor) => {
        if (vigente) definirImagem(valor);
      })
      .catch(() => {
        if (vigente) definirFalha(true);
      });
    return () => {
      vigente = false;
    };
  }, [url]);
  return (
    <article className="codigo-predio">
      <h3>{nome.replace(/^Prédio\s+/, "")}</h3>
      {url ? (
        falha ? (
          <Aviso erro>Não foi possível gerar o QR Code.</Aviso>
        ) : imagem ? (
          <>
            <img src={imagem} alt={`QR Code — ${nome}`} />
            <a
              href={imagem}
              download={`qr-${predio}.png`}
              className="botao secundario"
            >
              Baixar QR Code
            </a>
            <a
              className="endereco-qr"
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              {url}
            </a>
          </>
        ) : (
          <p>Gerando QR Code…</p>
        )
      ) : (
        <p className="contexto">
          Configure o endereço público do Firebase Hosting para gerar este QR
          Code.
        </p>
      )}
    </article>
  );
}
export default function CodigosPredios() {
  const mostra = useMostra();
  return (
    <div className="codigos">
      {mostra.predios.map((predio) => (
        <CodigoPredio key={predio.id} predio={predio.id} nome={predio.nome} />
      ))}
    </div>
  );
}
