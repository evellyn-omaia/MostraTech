import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { requisitar } from "../servicos/rest";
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
      ) : <span className="nome-aplicacao">SENAI</span>}
    </div>
  );
}
// Fotografias mudam raramente: cache em memória por revisão evita baixar de novo (cota de download do Spark).
const fotos = new Map<string, Promise<string>>();
function carregarFoto(id: string, revisao?: number) {
  const chave = `${id}:${revisao ?? ""}`;
  let foto = fotos.get(chave);
  if (!foto) {
    foto = requisitar<{ conteudo: string } | null>(`imagens/${id}`).then((v) => v?.conteudo || "");
    foto.catch(() => fotos.delete(chave));
    fotos.set(chave, foto);
    if (fotos.size > 80) fotos.delete(fotos.keys().next().value!);
  }
  return foto;
}
export function FotoProjeto({
  url,
  nome,
  revisao,
  abrir,
}: {
  url?: string;
  nome: string;
  revisao?: number;
  abrir?: () => void;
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
      carregarFoto(url.slice(5), revisao).then(
        (conteudo) => {
          if (vigente) {
            definirFonte(conteudo);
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
        <button type="button" className="ampliar-foto" aria-label={`Ampliar fotografia de ${nome}`} onClick={() => abrir ? abrir() : definirAmpliada(true)}><img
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
    const elemento = dialogo.current;
    elemento?.showModal();
    const anteriorOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      // Fora de um dialog modal aberto, o elemento de origem ainda está inerte.
      // Fechar antes de devolver o foco também atende o novo formulário administrativo.
      elemento?.close();
      document.body.style.overflow = anteriorOverflow;
      anterior?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialogo}
      className="modal"
      aria-labelledby={tituloId}
      onClick={(e) => {
        if (e.target !== e.currentTarget || ocupado) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) fechar();
      }}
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
