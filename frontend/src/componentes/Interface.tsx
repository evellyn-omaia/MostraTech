import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { consultar } from "../servicos/rest";
import { X, ImageOff } from "lucide-react";
const logoLocalDisponivel = Object.keys(import.meta.glob("/public/marca/senai-oficial.svg")).length > 0;

export function Aviso({
  children,
  erro = false,
}: {
  children: ReactNode;
  erro?: boolean;
}) {
  return (
    <p
      className={`aviso${erro ? " erro" : ""}`}
      role={erro ? "alert" : "status"}
    >
      {children}
    </p>
  );
}
export function Marca({ login = false }: { login?: boolean }) {
  const [logoIndisponivel, definirLogoIndisponivel] = useState(false);
  return (
    <div className={login ? "marca marca-login" : "marca"}>
      {logoLocalDisponivel && !logoIndisponivel ? (
        <img
          src="/marca/senai-oficial.svg"
          alt="SENAI"
          onError={() => definirLogoIndisponivel(true)}
        />
      ) : null}
      <span className="nome-aplicacao">AmostraTec</span>
    </div>
  );
}
export function FotoProjeto({
  url,
  nome,
  revisao,
}: {
  url?: string;
  nome: string;
  revisao?: number;
}) {
  const [falhou, definirFalhou] = useState(false);
  const [fonte, definirFonte] = useState("");
  const [carregando, definirCarregando] = useState(false);
  const [ampliada, definirAmpliada] = useState(false);
  const elemento = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let vigente = true;
    definirFalhou(false);
    definirCarregando(false);
    definirFonte(url?.startsWith("rtdb:") ? "" : url || "");
    if (!url?.startsWith("rtdb:")) return;
    const carregar = () => {
      definirCarregando(true);
      consultar<{ conteudo: string } | null>(`imagens/${url.slice(5)}`).then(
        (valor) => {
          if (vigente) {
            definirFonte(valor?.conteudo || "");
            definirCarregando(false);
          }
        },
        () => {
          if (vigente) {
            definirFalhou(true);
            definirCarregando(false);
          }
        },
      );
    };
    if (!("IntersectionObserver" in window)) {
      carregar();
      return () => {
        vigente = false;
      };
    }
    const observador = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((e) => e.isIntersecting)) {
          observador.disconnect();
          carregar();
        }
      },
      { rootMargin: "200px" },
    );
    if (elemento.current) observador.observe(elemento.current);
    return () => {
      vigente = false;
      observador.disconnect();
    };
  }, [url, revisao]);
  return (
    <div className="foto-projeto" ref={elemento} aria-busy={carregando}>
      {fonte && !falhou ? (
        <button type="button" className="ampliar-foto" aria-label={`Ampliar fotografia de ${nome}`} onClick={() => definirAmpliada(true)}><img
          src={fonte}
          alt={nome}
          loading="lazy"
          decoding="async"
          onError={() => definirFalhou(true)}
        /></button>
      ) : (
        <span>
          <ImageOff size={28} /> {carregando ? "Carregando fotografia…" : "Foto indisponível"}
        </span>
      )}
      {ampliada && fonte && <Modal titulo={nome} fechar={() => definirAmpliada(false)}><img className="foto-ampliada" src={fonte} alt={nome} /></Modal>}
    </div>
  );
}
export function Modal({
  titulo,
  children,
  fechar,
  ocupado = false,
}: {
  titulo: string;
  children: ReactNode;
  fechar: () => void;
  ocupado?: boolean;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const tituloId = useId();
  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    dialogo.current?.showModal();
    const anteriorOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = anteriorOverflow;
      anterior?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialogo}
      className="modal"
      aria-labelledby={tituloId}
      onCancel={(e) => {
        e.preventDefault();
        if (!ocupado) fechar();
      }}
    >
      <div className="titulo-modal">
        <h2 id={tituloId}>{titulo}</h2>
        <button
          className="icone"
          disabled={ocupado}
          aria-label="Fechar"
          onClick={fechar}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
