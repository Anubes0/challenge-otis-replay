// Visão do técnico: a fila pessoal e a ordem dos atendimentos anteriores que podem ajudar.
// Funções puras. A visão por técnico desta demonstração é uma escolha de quem usa, não um login.
import { duracaoMinutos } from './atendimento.js';
import { estaAtiva, ordenarFila } from './ocorrencias.js';
import { vinculoAtivo } from './reincidencia.js';

export const TECNICO_PADRAO = 'tec-rafael';

// Fila pessoal: só as ocorrências atribuídas ao técnico. A prioridade organiza esta fila; ela não faz
// abrir um chamado de outra pessoa. "Concluídos": resolvidos em que ele era o responsável ou fez visita.
export function atendimentosDoTecnico(ocorrencias, visitas, tecnicoId) {
  if (!tecnicoId) return { ativos: [], concluidos: [] };
  const visitou = new Set(visitas.filter((v) => v.technicianId === tecnicoId).map((v) => v.occurrenceId));
  return {
    ativos: ordenarFila(ocorrencias.filter((o) => estaAtiva(o) && o.technicianId === tecnicoId)),
    concluidos: ocorrencias.filter((o) => !estaAtiva(o) && (o.technicianId === tecnicoId || visitou.has(o.id)))
      .sort((a, b) => (b.resolvedAt || b.createdAt).localeCompare(a.resolvedAt || a.createdAt)),
  };
}

const RELATO = { Porta: 'relato de porta', Parada: 'relato de parada', Energia: 'relato de energia', Ruído: 'relato de ruído', Outro: 'relato de outro tipo' };
export const descreverRelato = (categoria) => RELATO[categoria] || 'relato sem categoria';

export const GRUPOS = {
  1: 'Reincidência confirmada',
  2: 'Mesmo tipo de relato',
  3: 'Outros registros do equipamento',
};

export const MOTIVO_MAIS_RECENTE = 'Registro mais recente deste equipamento';

// Ordem factual dos registros anteriores do MESMO equipamento (vindos de obterContextoEquipamento):
// 1) reincidência confirmada (antecedente deste caso ou retorno confirmado entre registros anteriores);
// 2) mesma categoria do relato atual; 3) os demais. Dentro do grupo, do mais recente para o mais antigo.
// Cada item diz o motivo. Não há pontuação nem semelhança calculada; "pode ajudar" não é reincidência.
// O registro mais recente do equipamento é identificado (a tela garante que ele fique visível).
export function ordenarPorRelevancia(contexto, atual) {
  const anteriores = new Set(contexto.registros.map((r) => r.ocorrencia.id));
  const antecedentes = new Set(contexto.vinculoComAnterior.map((x) => x.ocorrencia.id));
  const maisRecenteId = [...contexto.registros].sort((a, b) => b.ocorrencia.createdAt.localeCompare(a.ocorrencia.createdAt))[0]?.ocorrencia.id;
  const ligacoes = new Map();
  const anotar = (id, texto) => ligacoes.set(id, [...(ligacoes.get(id) || []), texto]);
  for (const r of contexto.registros) {
    for (const { ocorrencia: depois } of r.posteriores) {
      if (!anteriores.has(depois.id)) continue;
      anotar(r.ocorrencia.id, `Reincidência confirmada: ${depois.code} foi registrada como retorno deste caso`);
      anotar(depois.id, `Reincidência confirmada: retorno de ${r.ocorrencia.code}`);
    }
  }
  return contexto.registros.map((r) => {
    const id = r.ocorrencia.id;
    const reincidencia = [];
    if (antecedentes.has(id)) reincidencia.push(`Reincidência confirmada: antecedente de ${atual.code}`);
    reincidencia.push(...(ligacoes.get(id) || []));
    const mesmaCategoria = r.ocorrencia.category === atual.category;
    const grupo = reincidencia.length ? 1 : mesmaCategoria ? 2 : 3;
    const motivos = [
      ...reincidencia,
      mesmaCategoria
        ? `Mesmo equipamento · ${descreverRelato(r.ocorrencia.category)}`
        : `Mesmo equipamento · ${descreverRelato(r.ocorrencia.category)} (o atual é ${descreverRelato(atual.category)})`,
      ...(id === maisRecenteId ? [MOTIVO_MAIS_RECENTE] : []),
    ];
    return { ...r, grupo, motivos, mesmaCategoria, antecedenteDoAtual: antecedentes.has(id), maisRecente: id === maisRecenteId };
  }).sort((a, b) => Number(b.antecedenteDoAtual) - Number(a.antecedenteDoAtual) || a.grupo - b.grupo
    || b.ocorrencia.createdAt.localeCompare(a.ocorrencia.createdAt));
}

// O próximo relato no mesmo equipamento depois de uma ocorrência: um fato do histórico, não um juízo.
// Mede o intervalo a partir da resolução (se já havia), senão da última visita concluída antes do novo
// relato, senão da abertura. Sem vínculo confirmado, não indica por si só que a intervenção falhou.
export function proximoRelato(ocorrencia, doEquipamento, visitas, vinculos) {
  const depois = doEquipamento
    .filter((o) => o.id !== ocorrencia.id && o.createdAt > ocorrencia.createdAt)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  if (!depois) return null;
  const resolvidaAntes = Boolean(ocorrencia.resolvedAt && ocorrencia.resolvedAt <= depois.createdAt);
  const ultimaVisita = visitas
    .filter((v) => v.occurrenceId === ocorrencia.id && v.endedAt && v.endedAt <= depois.createdAt)
    .sort((a, b) => a.endedAt.localeCompare(b.endedAt)).at(-1);
  const [referencia, desde] = resolvidaAntes ? ['resolucao', ocorrencia.resolvedAt]
    : ultimaVisita ? ['visita', ultimaVisita.endedAt] : ['abertura', ocorrencia.createdAt];
  return {
    ocorrenciaId: depois.id, referencia, minutos: duracaoMinutos(desde, depois.createdAt), resolvidaAntes,
    mesmaCategoria: depois.category === ocorrencia.category,
    vinculado: vinculos.some((l) => vinculoAtivo(l) && l.earlierOccurrenceId === ocorrencia.id && l.laterOccurrenceId === depois.id),
  };
}

export const REFERENCIA_INTERVALO = { resolucao: 'da resolução', visita: 'da última visita', abertura: 'da abertura' };
