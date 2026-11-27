// Regras de domínio do REPLAY (sem React e sem armazenamento): podem ser testadas isoladamente
// e reaproveitadas quando o serviço local for trocado pela API.

export const CATEGORIAS = ['Porta', 'Parada', 'Energia', 'Ruído', 'Outro'];
export const CONDICOES = ['Sim', 'Não', 'Não informado'];
export const PRIORIDADES = ['Emergência', 'Alta', 'Normal'];
// 'Aguardando encerramento' (bloco 02): visita concluída sem pendência, ainda não resolvida explicitamente.
export const SITUACOES = ['Aberta', 'Encaminhada', 'Em atendimento', 'Pendente', 'Aguardando encerramento', 'Resolvida'];
export const SITUACOES_ATIVAS = SITUACOES.filter((s) => s !== 'Resolvida');

const ORDEM_PRIORIDADE = { Emergência: 0, Alta: 1, Normal: 2 };

export const estaAtiva = (ocorrencia) => ocorrencia.status !== 'Resolvida';

// Regra 1 do produto: encaminhar não depende de consultar o histórico. A única trava é não
// encaminhar um registro histórico já resolvido.
export function podeEncaminhar(ocorrencia) {
  return Boolean(ocorrencia) && estaAtiva(ocorrencia);
}

export function validarNovaOcorrencia(dados, equipamentos) {
  const erros = {};
  const texto = (v) => (typeof v === 'string' ? v.trim() : '');

  if (!dados.buildingId) erros.buildingId = 'Escolha o prédio onde fica o elevador.';
  if (!dados.equipmentId) {
    erros.equipmentId = dados.buildingId ? 'Escolha o equipamento deste prédio.' : 'Escolha primeiro o prédio para ver os equipamentos.';
  } else {
    const equipamento = equipamentos.find((e) => e.id === dados.equipmentId);
    if (!equipamento) erros.equipmentId = 'Equipamento não encontrado. Escolha um da lista.';
    else if (equipamento.buildingId !== dados.buildingId) erros.equipmentId = 'Este equipamento não pertence ao prédio escolhido.';
  }
  if (!CATEGORIAS.includes(dados.category)) erros.category = 'Escolha a categoria do relato.';

  const resumo = texto(dados.summary);
  if (!resumo) erros.summary = 'Descreva o problema em uma frase curta.';
  else if (resumo.length < 5) erros.summary = 'O resumo precisa ter pelo menos 5 caracteres.';
  else if (resumo.length > 120) erros.summary = 'Use no máximo 120 caracteres no resumo.';

  const descricao = texto(dados.description);
  if (!descricao) erros.description = 'Registre o que foi relatado.';
  else if (descricao.length < 10) erros.description = 'Detalhe um pouco mais o relato (mínimo de 10 caracteres).';
  else if (descricao.length > 1000) erros.description = 'Use no máximo 1000 caracteres na descrição.';

  if (!CONDICOES.includes(dados.peopleTrappedReported)) erros.peopleTrappedReported = 'Informe se há pessoas retidas (Sim, Não ou Não informado).';
  if (!CONDICOES.includes(dados.unwellReported)) erros.unwellReported = 'Informe se há mal-estar relatado (Sim, Não ou Não informado).';
  if (!PRIORIDADES.includes(dados.priority)) erros.priority = 'Escolha a prioridade operacional.';

  return { valido: Object.keys(erros).length === 0, erros };
}

// Código legível e sequencial por ano de abertura, por exemplo OC-2026-0007.
export function formatarCodigo(sequencia, data) {
  return `OC-${new Date(data).getFullYear()}-${String(sequencia).padStart(4, '0')}`;
}

// "Em aberto" conta todas as ativas, inclusive Em atendimento, Pendente e Aguardando encerramento.
export function calcularContadores(ocorrencias) {
  const ativas = ocorrencias.filter(estaAtiva);
  const com = (s) => ocorrencias.filter((o) => o.status === s).length;
  return {
    emAberto: ativas.length,
    semResponsavel: ativas.filter((o) => !o.technicianId).length,
    encaminhadas: com('Encaminhada'),
    emAtendimento: com('Em atendimento'),
    pendentes: com('Pendente'),
    aguardandoEncerramento: com('Aguardando encerramento'),
  };
}

// Carga real do técnico: quantidade de ocorrências ativas atribuídas a ele.
export function cargaDoTecnico(technicianId, ocorrencias) {
  return ocorrencias.filter((o) => estaAtiva(o) && o.technicianId === technicianId).length;
}

const normalizar = (s) => (s || '').toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[̀-ͯ]/g, '');

// Busca por código, prédio, equipamento e resumo; filtros combináveis de situação, prioridade e equipamento.
export function filtrarOcorrencias(ocorrencias, filtros, { equipamentosPorId, prediosPorId }) {
  const termo = normalizar(filtros.texto).trim();
  return ocorrencias.filter((o) => {
    if (filtros.situacao === 'ativas' && !estaAtiva(o)) return false;
    if (filtros.situacao && filtros.situacao !== 'ativas' && o.status !== filtros.situacao) return false;
    if (filtros.prioridade && o.priority !== filtros.prioridade) return false;
    if (filtros.equipmentId && o.equipmentId !== filtros.equipmentId) return false;
    if (!termo) return true;
    const eq = equipamentosPorId[o.equipmentId];
    const predio = eq ? prediosPorId[eq.buildingId] : null;
    const alvo = [o.code, o.summary, eq?.code, eq?.label, predio?.name].map(normalizar).join(' | ');
    return alvo.includes(termo);
  });
}

// Fila: ativas primeiro, por prioridade e da mais antiga para a mais recente (quem espera há mais
// tempo aparece antes); registros resolvidos depois, do mais recente para o mais antigo.
export function ordenarFila(ocorrencias) {
  return [...ocorrencias].sort((a, b) => {
    const ativaA = estaAtiva(a), ativaB = estaAtiva(b);
    if (ativaA !== ativaB) return ativaA ? -1 : 1;
    if (ativaA) {
      const p = ORDEM_PRIORIDADE[a.priority] - ORDEM_PRIORIDADE[b.priority];
      return p !== 0 ? p : a.createdAt.localeCompare(b.createdAt);
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export const filtrosVazios = () => ({ texto: '', situacao: '', prioridade: '', equipmentId: '' });
export const temFiltros = (f) => Boolean(f.texto.trim() || f.situacao || f.prioridade || f.equipmentId);
