// Armazenamento LOCAL da demonstração (localStorage deste navegador). Não é banco compartilhado:
// outro navegador ou outra pessoa não vê estes dados. Só o serviço usa este módulo.
import { VERSAO_DADOS } from '../dados/exemplos.js';

export const CHAVE = 'replay.demo.dados';
const CHAVE_COPIA = 'replay.demo.copia-antes-de-restaurar';
export const CHAVE_PREFERENCIAS = 'replay.demo.visao';
export const chaveCopiaMigracao = (versao) => `replay.demo.copia-antes-da-migracao-v${versao}`;

export class ErroArmazenamento extends Error {
  constructor(tipo, mensagem, causa) {
    super(mensagem);
    this.name = 'ErroArmazenamento';
    this.tipo = tipo;            // 'indisponivel' | 'invalido' | 'gravacao' | 'migracao'
    this.cause = causa;
  }
}

const COLECOES_V1 = ['buildings', 'equipment', 'technicians', 'occurrences', 'visits', 'events', 'recurrenceLinks'];
const COLECOES_V2 = [...COLECOES_V1, 'attachments', 'pendingItems', 'waitingPeriods'];

// Formatos conhecidos: a versão 1 (bloco 01) é aceita para ser migrada; a atual é usada direto.
function formatoValido(d) {
  if (!d || !Number.isInteger(d.sequencia)) return false;
  if (d.versao === 1) return COLECOES_V1.every((k) => Array.isArray(d[k]));
  if (d.versao === 2) return COLECOES_V2.every((k) => Array.isArray(d[k])) && Number.isInteger(d.sequenciaEventos);
  return false;
}

export function criarArmazenamentoLocal(storageInformado) {
  // Acesso adiado: em navegadores que bloqueiam o armazenamento, até ler `localStorage` gera exceção.
  const storage = () => storageInformado ?? globalThis.localStorage;
  return {
    // Devolve { estado: 'vazio' } na primeira vez ou { estado: 'ok', dados } (versão 1 ou atual).
    // Conteúdo ilegível ou de versão desconhecida gera erro e NÃO é apagado.
    ler() {
      let texto;
      try {
        texto = storage().getItem(CHAVE);
      } catch (e) {
        throw new ErroArmazenamento('indisponivel', 'O navegador bloqueou o armazenamento local desta página.', e);
      }
      if (texto === null) return { estado: 'vazio' };
      let dados;
      try {
        dados = JSON.parse(texto);
      } catch (e) {
        throw new ErroArmazenamento('invalido', 'Os dados salvos desta demonstração estão ilegíveis.', e);
      }
      if (!formatoValido(dados)) {
        throw new ErroArmazenamento('invalido', `Os dados salvos estão em um formato que esta versão não reconhece (esperado até a versão ${VERSAO_DADOS}).`);
      }
      return { estado: 'ok', dados };
    },

    gravar(dados) {
      try {
        storage().setItem(CHAVE, JSON.stringify(dados));
      } catch (e) {
        throw new ErroArmazenamento('gravacao', 'Não foi possível salvar neste navegador (armazenamento cheio ou bloqueado). A alteração não foi aplicada e os registros anteriores foram mantidos.', e);
      }
    },

    // Antes de restaurar os exemplos, guarda uma cópia do conteúdo atual (mesmo inválido).
    guardarCopia() {
      try {
        const atual = storage().getItem(CHAVE);
        if (atual !== null) storage().setItem(CHAVE_COPIA, atual);
      } catch {
        // sem cópia possível; a restauração foi confirmada pela pessoa
      }
    },

    // Preferências da visão de demonstração (técnico escolhido). Ficam fora dos dados de negócio e, se o
    // navegador bloquear o armazenamento, a tela segue com o padrão em vez de falhar.
    lerPreferencias() {
      try {
        const texto = storage().getItem(CHAVE_PREFERENCIAS);
        const valor = texto ? JSON.parse(texto) : {};
        return valor && typeof valor === 'object' ? valor : {};
      } catch {
        return {};
      }
    },

    gravarPreferencias(preferencias) {
      try {
        storage().setItem(CHAVE_PREFERENCIAS, JSON.stringify(preferencias));
        return true;
      } catch {
        return false;
      }
    },

    // Antes de gravar dados migrados: sem cópia, não migra (o original continua intacto).
    guardarCopiaMigracao(versaoAnterior) {
      try {
        const atual = storage().getItem(CHAVE);
        if (atual !== null) storage().setItem(chaveCopiaMigracao(versaoAnterior), atual);
      } catch (e) {
        throw new ErroArmazenamento('migracao', 'Não foi possível guardar a cópia de segurança antes de atualizar o formato dos dados. Nada foi alterado.', e);
      }
    },
  };
}

// Armazenamento em memória com a mesma interface do localStorage (testes automatizados).
export function criarStorageEmMemoria(inicial = {}) {
  const mapa = new Map(Object.entries(inicial));
  return {
    getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
    setItem: (k, v) => { mapa.set(k, String(v)); },
    removeItem: (k) => { mapa.delete(k); },
    get tamanho() { return mapa.size; },
  };
}
