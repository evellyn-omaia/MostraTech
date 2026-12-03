import { useState } from "react";
import type { FormEvent } from "react";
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
export default function Login() {
  const [email, definirEmail] = useState("");
  const [senha, definirSenha] = useState("");
  const [aviso, definirAviso] = useState("");
  const [ocupado, definirOcupado] = useState(false);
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
    <main className="cartao-login">
      <header className="cabecalho-login">
        <Marca login />
      </header>
      <section className="corpo-login">
        <h1>Entrar</h1>
        <p className="descricao-login">Sistema de votação</p>
        {!firebaseConfigurado && (
          <Aviso>O acesso aguarda a configuração do Firebase.</Aviso>
        )}
        <form onSubmit={entrar}>
          <label>
            <span className="somente-leitor">E-mail</span>
            <input
              aria-label="E-mail"
              type="email"
              placeholder="E-mail"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => definirEmail(e.target.value)}
            />
          </label>
          <label>
            <span className="somente-leitor">Senha</span>
            <input
              aria-label="Senha"
              type="password"
              placeholder="Senha"
              required
              autoComplete="current-password"
              value={senha}
              onChange={(e) => definirSenha(e.target.value)}
            />
          </label>
          {aviso && <Aviso>{aviso}</Aviso>}
          <button
            className="botao-principal"
            disabled={ocupado || !firebaseConfigurado}
          >
            {ocupado ? "Entrando…" : "Entrar"}
          </button>
          <button
            type="button"
            className="secundario"
            disabled={ocupado || !firebaseConfigurado}
            onClick={google}
          >
            Entrar com Google
          </button>
          <button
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
          </button>
        </form>
      </section>
    </main>
  );
}
