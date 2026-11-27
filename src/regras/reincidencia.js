// Vínculos de reincidência (bloco 03): uma pessoa confirma que uma nova ocorrência é retorno de uma
// anterior, já resolvida, do mesmo equipamento. O vínculo é interpretação humana registrada: não prova
// a mesma causa técnica. Funções puras, usadas pelo serviço (validação definitiva) e pela tela.

export const MIN_JUSTIFICATIVA = 10;
export const MIN_MOTIVO_INVALIDACAO = 5;

// Vínculos antigos não têm status: valem como ativos por compatibilidade.
export const vinculoAtivo = (l) => (l.status ?? 'Ativo') === 'Ativo' && !l.invalidatedAt;
export const estadoDoVinculo = (l) => (vinculoAtivo(l) ? 'Ativo' : 'Invalidado');

export const antecedenteAtivo = (vinculos, occurrenceId) =>
  vinculos.find((l) => l.laterOccurrenceId === occurrenceId && vinculoAtivo(l)) || null;

const texto = (v) => (typeof v === 'string' ? v.trim() : '');

// Por que uma ocorrência não pode ser o antecedente de `posterior` (null = pode).
export function motivoInelegivel(anterior, posterior) {
  if (!anterior || !posterior) return 'Ocorrência não encontrada.';
  if (anterior.id === posterior.id) return 'É a própria ocorrência.';
  if (anterior.equipmentId !== posterior.equipmentId) return 'É de outro equipamento.';
  if (anterior.createdAt >= posterior.createdAt) return 'Foi aberta depois desta ocorrência (ou no mesmo instante).';
  if (anterior.status !== 'Resolvida') return `Ainda não está resolvida (situação atual: ${anterior.status}).`;
  if (!anterior.resolvedAt) return 'A resolução não tem data documentada.';
  if (anterior.resolvedAt > posterior.createdAt) return 'Só foi resolvida depois da abertura desta ocorrência.';
  return null;
}

// Adicionar a aresta anterior → posterior cria ciclo se já existe caminho posterior → … → anterior.
export function criaCiclo(vinculos, earlierId, laterId) {
  if (earlierId === laterId) return true;
  const ativos = vinculos.filter(vinculoAtivo);
  const vistos = new Set();
  const fila = [laterId];
  while (fila.length) {
    const atual = fila.shift();
    if (atual === earlierId) return true;
    if (vistos.has(atual)) continue;
    vistos.add(atual);
    for (const l of ativos) if (l.earlierOccurrenceId === atual) fila.push(l.laterOccurrenceId);
  }
  return false;
}

// Validação completa de um vínculo novo. `ignorarVinculoId`: o vínculo que está sendo substituído.
export function validarNovoVinculo({ anterior, posterior, vinculos, justificativa, ignorarVinculoId = null }) {
  const erros = {};
  const considerados = vinculos.filter((l) => l.id !== ignorarVinculoId);
  const inelegivel = motivoInelegivel(anterior, posterior);
  if (inelegivel) erros.anterior = inelegivel;
  else if (considerados.some((l) => vinculoAtivo(l) && l.earlierOccurrenceId === anterior.id && l.laterOccurrenceId === posterior.id)) {
    erros.anterior = 'Já existe um vínculo ativo entre essas duas ocorrências.';
  } else if (antecedenteAtivo(considerados, posterior.id)) {
    erros.anterior = 'Esta ocorrência já tem um antecedente ativo. Invalide ou substitua o vínculo atual antes.';
  } else if (criaCiclo(considerados, anterior.id, posterior.id)) {
    erros.anterior = 'Este vínculo fecharia um ciclo entre ocorrências já vinculadas.';
  }
  const j = texto(justificativa);
  if (!j) erros.justificativa = 'Explique, com base nos registros, por que considera um retorno.';
  else if (j.length < MIN_JUSTIFICATIVA) erros.justificativa = `Detalhe a justificativa (mínimo de ${MIN_JUSTIFICATIVA} caracteres).`;
  return { valido: Object.keys(erros).length === 0, erros };
}

export function validarInvalidacao(vinculo, motivo) {
  const erros = {};
  if (!vinculo) erros.geral = 'Vínculo não encontrado.';
  else if (!vinculoAtivo(vinculo)) erros.geral = 'Este vínculo já foi invalidado.';
  if (texto(motivo).length < MIN_MOTIVO_INVALIDACAO) erros.motivo = 'Explique por que o vínculo deixa de valer.';
  return { valido: Object.keys(erros).length === 0, erros };
}

// Candidatas a antecedente: as do mesmo equipamento, separando as elegíveis das demais (com motivo).
// Semelhança de categoria é só uma pista exibida; nunca confirma nada sozinha.
export function classificarCandidatas(posterior, ocorrencias, vinculos, { ignorarVinculoId = null } = {}) {
  const doEquipamento = ocorrencias.filter((o) => o.equipmentId === posterior.equipmentId && o.id !== posterior.id);
  const considerados = vinculos.filter((l) => l.id !== ignorarVinculoId);
  const atual = antecedenteAtivo(vinculos, posterior.id);
  const elegiveis = [];
  const inelegiveis = [];
  for (const o of doEquipamento.sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    let motivo = motivoInelegivel(o, posterior);
    if (!motivo && atual && atual.earlierOccurrenceId === o.id) motivo = 'É o antecedente atual.';
    if (!motivo && criaCiclo(considerados, o.id, posterior.id)) motivo = 'Fecharia um ciclo entre ocorrências já vinculadas.';
    if (motivo) inelegiveis.push({ ocorrencia: o, motivo });
    else elegiveis.push({ ocorrencia: o, mesmaCategoria: o.category === posterior.category });
  }
  let semCandidatas = null;
  if (elegiveis.length === 0) {
    semCandidatas = doEquipamento.length === 0
      ? 'Não há outras ocorrências registradas para este equipamento.'
      : 'Nenhuma ocorrência deste equipamento estava resolvida, com data documentada, antes da abertura desta.';
  }
  return { elegiveis, inelegiveis, semCandidatas };
}
