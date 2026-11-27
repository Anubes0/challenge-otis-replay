// Navegação por endereço e o "Voltar" que retorna à origem. Funções puras, testáveis sem navegador.
// A entrada do produto é a visão do técnico (Meus atendimentos); a Operação é visão de apoio.
export const PAGINA_INICIAL = 'meus-atendimentos';
const COM_OCORRENCIA = ['meus-atendimentos', 'atendimento', 'replay'];
const PRECISA_OCORRENCIA = ['atendimento', 'replay'];
// Telas de consulta abertas a partir de outra: guardam a origem para o "Voltar".
export const CONSULTAS = ['atendimento', 'replay', 'comparar'];

const decodificar = (x) => { try { return decodeURIComponent(x); } catch { return x; } };
const rota = (pagina, ocorrenciaId = null, outraId = null) => ({ pagina, ocorrenciaId, outraId });

// #/meus-atendimentos[/<id>], #/equipamentos, #/operacao, #/gestao, #/atendimento/<id>, #/replay/<id>, #/comparar/<id>/<id>
export function lerEndereco(hash) {
  const [p, a, b] = (hash || '').replace(/^#\/?/, '').split('/').map(decodificar);
  if (PRECISA_OCORRENCIA.includes(p) && !a) return rota(PAGINA_INICIAL);
  if (COM_OCORRENCIA.includes(p)) return rota(p, a || null);
  if (p === 'comparar' && a && b) return rota(p, a, b);
  if (p === 'equipamentos' || p === 'operacao' || p === 'gestao') return rota(p);
  return rota(PAGINA_INICIAL);
}

export function enderecoDe({ pagina, ocorrenciaId, outraId }) {
  const partes = [pagina];
  if (COM_OCORRENCIA.includes(pagina) && ocorrenciaId) partes.push(ocorrenciaId);
  if (pagina === 'comparar') partes.push(ocorrenciaId, outraId);
  return `#/${partes.map((x) => encodeURIComponent(x)).join('/')}`;
}

export const mesmaRota = (a, b) => Boolean(a && b) && enderecoDe(a) === enderecoDe(b) && (a.ocorrenciaId ?? null) === (b.ocorrenciaId ?? null);

// Pilha de origens: abrir uma consulta (ou pedir `empilhar`) guarda a tela atual; ir para uma tela
// principal por outro caminho recomeça a pilha.
export function pilhaAoNavegar(pilha, atual, destino, { empilhar = false } = {}) {
  if (mesmaRota(atual, destino)) return pilha;
  if (CONSULTAS.includes(destino.pagina) || empilhar) return [...pilha, atual];
  return [];
}

// Para onde o "Voltar" leva. Sem origem guardada (por exemplo, depois de recarregar), volta ao caso:
// em Meus atendimentos, se a ocorrência é do técnico da visão; senão, na Operação.
export function destinoDeVolta(pilha, atual, { ehDoTecnico = false } = {}) {
  if (pilha.length) return { destino: pilha.at(-1), pilha: pilha.slice(0, -1) };
  if (!atual.ocorrenciaId) return { destino: rota(PAGINA_INICIAL), pilha: [] };
  return { destino: rota(ehDoTecnico ? 'meus-atendimentos' : 'operacao', atual.ocorrenciaId), pilha: [] };
}

export function rotuloDeVolta(destino, codigo = null) {
  switch (destino.pagina) {
    case 'meus-atendimentos': return destino.ocorrenciaId && codigo ? `Voltar ao caso ${codigo}` : 'Voltar para Meus atendimentos';
    case 'atendimento': return 'Voltar para o registro da visita';
    case 'replay': return 'Voltar para o REPLAY';
    case 'comparar': return 'Voltar para a comparação';
    case 'equipamentos': return 'Voltar para o histórico de equipamentos';
    case 'gestao': return 'Voltar para a Gestão';
    default: return destino.ocorrenciaId && codigo ? `Voltar para ${codigo} na Operação` : 'Voltar para a Operação';
  }
}
