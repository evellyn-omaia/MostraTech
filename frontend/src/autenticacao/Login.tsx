import { useState } from "react";
import type { FormEvent } from "react";
import { Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  GoogleAuthProvider,
  signInWithPopup,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
} from "firebase/auth";
import { autenticacao, firebaseConfigurado } from "../configuracoes/firebase";
import { mensagem } from "../servicos/dados";
import { Aviso, Marca } from "../componentes/Interface";
import { registrarEnvio } from "../servicos/verificacaoEmail";
export default function Login() {
  const [email, definirEmail] = useState("");
  const [senha, definirSenha] = useState("");
  const [aviso, definirAviso] = useState("");
  const [ocupado, definirOcupado] = useState(false);
  const [mostrarSenha, definirMostrarSenha] = useState(false);
  async function entrar(evento: FormEvent) {
    evento.preventDefault();
    if (ocupado) return;
    definirOcupado(true);
    definirAviso("");
    try {
      await signInWithEmailAndPassword(autenticacao, email, senha);
    } catch (erro) {
      definirAviso(mensagem(erro));
    } finally {
      definirOcupado(false);
    }
  }
  async function cadastrar() {
    if (ocupado || !email || senha.length < 6) {
      definirAviso("Informe e-mail e senha com pelo menos 6 caracteres.");
      return;
    }
    definirOcupado(true);
    definirAviso("");
    try {
      const credencial = await createUserWithEmailAndPassword(
        autenticacao,
        email,
        senha,
      );
      await sendEmailVerification(credencial.user);
      registrarEnvio(credencial.user.uid);
    } catch (erro) {
      definirAviso(mensagem(erro));
    } finally {
      definirOcupado(false);
    }
  }
  async function google() {
    if (ocupado) return;
    definirOcupado(true);
    definirAviso("");
    try {
      await signInWithPopup(autenticacao, new GoogleAuthProvider());
    } catch (erro) {
      definirAviso(mensagem(erro));
    } finally {
      definirOcupado(false);
    }
  }
  async function recuperar() {
    if (!email) {
      definirAviso("Informe seu e-mail para recuperar a senha.");
      return;
    }
    definirOcupado(true);
    try {
      await sendPasswordResetEmail(autenticacao, email);
      definirAviso(
        "Se houver uma conta, as instruções serão enviadas por e-mail.",
      );
    } catch (erro) {
      definirAviso(mensagem(erro));
    } finally {
      definirOcupado(false);
    }
  }
  return (
    <main className="pagina-login">
      <Marca login />
      <section className="cartao-login corpo-login" aria-labelledby="titulo-login">
        <div className="simbolo-acesso" aria-hidden="true"><LockKeyhole size={23} /></div>
        <h1 id="titulo-login">Bem-vindo(a)!</h1>
        <p className="descricao-login">Acesse sua conta para continuar</p>
        {!firebaseConfigurado && (
          <Aviso>O acesso aguarda a configuração do Firebase.</Aviso>
        )}
        <form onSubmit={entrar}>
          <label>
            E-mail
            <span className="campo-icone"><Mail size={18} aria-hidden="true" />
            <input
              aria-label="E-mail"
              type="email"
              placeholder="Digite seu e-mail"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => definirEmail(e.target.value)}
            />
            </span>
          </label>
          <label>
            Senha
            <span className="campo-icone"><LockKeyhole size={18} aria-hidden="true" />
            <input
              aria-label="Senha"
              type={mostrarSenha ? "text" : "password"}
              placeholder="Digite sua senha"
              required
              autoComplete="current-password"
              value={senha}
              onChange={(e) => definirSenha(e.target.value)}
            />
            <button type="button" className="revelar-senha" aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"} aria-pressed={mostrarSenha} onClick={() => definirMostrarSenha(!mostrarSenha)}>
              {mostrarSenha ? <EyeOff size={18} /> : <Eye size={18} />}
            </button></span>
          </label>
          {aviso && <Aviso>{aviso}</Aviso>}
          <button
            className="botao-principal"
            disabled={ocupado || !firebaseConfigurado}
          >
            {ocupado ? "Entrando…" : "Entrar"}
          </button>
          <div className="separador-login"><span>ou continue com</span></div>
          <button
            type="button"
            className="secundario"
            disabled={ocupado || !firebaseConfigurado}
            onClick={google}
          >
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.2h6.7c3.9-3.6 6-8.9 6-15.1Z"/><path fill="#34A853" d="M24 44c5.4 0 9.9-1.8 13.2-4.8l-6.7-5.2c-1.8 1.2-4 1.9-6.5 1.9-5.2 0-9.6-3.5-11.2-8.2H5.9V33A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.8 27.7a12 12 0 0 1 0-7.4V15H5.9a20 20 0 0 0 0 18l6.9-5.3Z"/><path fill="#EA4335" d="M24 12.1c2.9 0 5.5 1 7.6 3l5.7-5.7A19 19 0 0 0 24 4 20 20 0 0 0 5.9 15l6.9 5.3c1.6-4.7 6-8.2 11.2-8.2Z"/></svg>
            Entrar com Google
          </button>
          <div className="links-login"><button
            type="button"
            className="botao-texto"
            disabled={ocupado || !firebaseConfigurado}
            onClick={cadastrar}
          >
            Criar conta pública
          </button>
          <button
            type="button"
            className="botao-texto"
            disabled={ocupado || !firebaseConfigurado}
            onClick={recuperar}
          >
            Esqueci minha senha
          </button></div>
          <p className="contexto orientacao-professor">Professores do SENAI devem utilizar seu e-mail institucional (@docente.senai.br) para participar da votação dos professores.</p>
        </form>
      </section>
    </main>
  );
}
