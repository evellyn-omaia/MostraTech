import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import GerenciarAdministradores from '../administrativo/GerenciarAdministradores';
import { executar } from '../servicos/dados';
import { requisitar } from '../servicos/rest';
vi.mock('../servicos/dados', () => ({ executar: vi.fn(), mensagem: (e: Error) => e.message }));
vi.mock('../servicos/rest', () => ({ requisitar: vi.fn() }));
vi.mock('../autenticacao/Sessao', () => ({ useSessao: () => ({ conta: { uid: 'atual' } }) }));
const verificado = (email: string) => ({ email, registradoEm: 1 });
const usuarios = {
  atual: { id: 'atual', nome: 'Zélia Atual', email: 'z@example.test', perfil: 'administrador', ativo: true, criadoEm: 1 },
  prof: { id: 'prof', nome: 'Álvaro Professor', email: 'a@docente.senai.br', perfil: 'professor', ativo: true, criadoEm: 1, verificacaoEmail: verificado('a@docente.senai.br') },
  vis: { id: 'vis', nome: 'Bruna Visitante', email: 'b@example.test', perfil: 'publico', ativo: true, criadoEm: 1, verificacaoEmail: verificado('b@example.test') },
  pend: { id: 'pend', nome: 'Carla Pendente', email: 'c@example.test', perfil: 'publico', ativo: true, criadoEm: 1 },
  ina: { id: 'ina', nome: 'Davi Inativo', email: 'd@example.test', perfil: 'publico', ativo: false, criadoEm: 1, verificacaoEmail: verificado('d@example.test') },
  antigo: { id: 'antigo', nome: 'Edu Trocou', email: 'novo@example.test', perfil: 'publico', ativo: true, criadoEm: 1, verificacaoEmail: verificado('velho@example.test') },
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requisitar).mockResolvedValue(structuredClone(usuarios));
  vi.mocked(executar).mockResolvedValue({ data: { autorizado: true } });
});
afterEach(cleanup);
async function abrir() {
  render(<GerenciarAdministradores />);
  fireEvent.click(screen.getByRole('button', { name: 'Gerenciar administradores' }));
  await waitFor(() => expect(screen.getByText('6 resultados')).toBeTruthy());
  expect(requisitar).toHaveBeenCalledWith('usuarios');
}
const linha = (nome: string) => screen.getByText(nome).closest('li')!;
it('lista em ordem alfabética com perfil, situação e ações corretas por elegibilidade', async () => {
  await abrir();
  const nomes = screen.getAllByRole('listitem').map((l) => l.querySelector('strong')?.textContent);
  expect(nomes).toEqual(['Álvaro Professor', 'Bruna Visitante', 'Carla Pendente', 'Davi Inativo', 'Edu Trocou', 'Zélia Atual']);
  expect(within(linha('Zélia Atual')).getByText('Já autorizado')).toBeTruthy();
  expect(within(linha('Álvaro Professor')).getByRole('button', { name: 'Tornar administrador' })).toBeTruthy();
  expect(within(linha('Bruna Visitante')).getByRole('button', { name: 'Tornar administrador' })).toBeTruthy();
  for (const nome of ['Carla Pendente', 'Edu Trocou', 'Davi Inativo'])
    expect(within(linha(nome)).queryByRole('button', { name: 'Tornar administrador' })).toBeNull();
  expect(within(linha('Davi Inativo')).getByText('Conta inativa')).toBeTruthy();
});
it('pesquisa, filtros e ordenação atualizam a quantidade de resultados', async () => {
  await abrir();
  fireEvent.change(screen.getByLabelText('Pesquisar'), { target: { value: 'alvaro' } });
  expect(screen.getByText('1 resultado')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Pesquisar'), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('Perfil'), { target: { value: 'publico' } });
  expect(screen.getByText('4 resultados')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Situação da conta'), { target: { value: 'inativa' } });
  expect(screen.getByText('1 resultado')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Situação da conta'), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'pendente' } });
  expect(screen.getByText('2 resultados')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('Ordem'), { target: { value: 'desc' } });
  expect(screen.getAllByRole('listitem')[0].querySelector('strong')?.textContent).toBe('Edu Trocou');
});
it('exige confirmação antes de promover e permite cancelar', async () => {
  await abrir();
  fireEvent.click(within(linha('Álvaro Professor')).getByRole('button', { name: 'Tornar administrador' }));
  expect(screen.getByText('Conceder acesso administrativo?')).toBeTruthy();
  expect(executar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(executar).not.toHaveBeenCalled();
  fireEvent.click(within(linha('Álvaro Professor')).getByRole('button', { name: 'Tornar administrador' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar autorização' }));
  await waitFor(() => expect(screen.getByText(/agora é administrador/)).toBeTruthy());
  expect(executar).toHaveBeenCalledWith('administrar', { operacao: 'tornarAdministrador', id: 'prof' });
  expect(within(linha('Álvaro Professor')).getByText('Já autorizado')).toBeTruthy();
});
it('recusa do banco mantém a confirmação aberta com a mensagem', async () => {
  vi.mocked(executar).mockRejectedValueOnce(Error('Autorização recusada pelo banco.'));
  await abrir();
  fireEvent.click(within(linha('Bruna Visitante')).getByRole('button', { name: 'Tornar administrador' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar autorização' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('recusada'));
  expect(screen.getByText('Conceder acesso administrativo?')).toBeTruthy();
});
