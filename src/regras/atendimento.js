// Regras do atendimento (bloco 02): visitas, atualizações, esperas, conclusão, pendências e resolução.
// Funções puras: o serviço as usa para validar (de verdade) e a tela, para explicar o que falta.

export const RESULTADOS = [
  { codigo: 'restabelecido', rotulo: 'Restabelecido na verificação', permiteEncerrar: true },
  { codigo: 'nao_reproduzido', rotulo: 'Relato não reproduzido na verificação', permiteEncerrar: true },
  { codigo: 'parcial', rotulo: 'Parcial', permiteEncerrar: false },
  { codigo: 'nao_restabelecido', rotulo: 'Não restabelecido', permiteEncerrar: false },
  { codigo: 'nao_verificado', rotulo: 'Não verificado', permiteEncerrar: false },
];
export const resultadoPorCodigo = Object.fromEntries(RESULTADOS.map((r) => [r.codigo, r]));
export const TIPOS_ATUALIZACAO = ['Observação', 'Intervenção'];
export const TIPOS_CORRIGIVEIS = ['Observação', 'Intervenção'];
export const MOTIVOS_ESPERA = ['Aguardando acesso', 'Aguardando orientação', 'Aguardando material'];

const texto = (v) => (typeof v === 'string' ? v.trim() : '');

// Desempate determinístico: mesmo instante → ordem de registro (seq) → id.
export function compararEventos(a, b) {
  return a.occurredAt.localeCompare(b.occurredAt) || (a.seq ?? 0) - (b.seq ?? 0) || a.id.localeCompare(b.id);
}

export const visitaEmAndamento = (visitas, occurrenceId) =>
  visitas.find((v) => v.occurrenceId === occurrenceId && v.status === 'Em andamento') || null;
export const esperaAberta = (esperas, visitId) => esperas.find((w) => w.visitId === visitId && !w.endedAt) || null;
export const pendenciasAbertas = (itens, occurrenceId) => itens.filter((p) => p.occurrenceId === occurrenceId && p.status === 'Aberta');

export function motivoParaNaoIniciarVisita(ocorrencia, visitas) {
  if (!ocorrencia) return 'Ocorrência não encontrada.';
  if (ocorrencia.status === 'Resolvida') return 'Esta ocorrência está resolvida. Se o problema voltar, registre uma nova ocorrência.';
  if (!ocorrencia.technicianId) return 'Defina um técnico responsável antes de iniciar a visita.';
  if (visitaEmAndamento(visitas, ocorrencia.id)) return 'Já existe uma visita em andamento nesta ocorrência.';
  return null;
}

export function motivoParaNaoEncaminhar(ocorrencia, visitas) {
  if (!ocorrencia) return 'Ocorrência não encontrada.';
  if (ocorrencia.status === 'Resolvida') return 'Esta ocorrência já está resolvida e é mantida só para consulta. Ela não pode ser encaminhada.';
  if (visitaEmAndamento(visitas, ocorrencia.id)) {
    return 'Há uma visita em andamento. Conclua a visita, registrando o resultado e a pendência, antes de trocar o responsável.';
  }
  return null;
}

export function validarAtualizacao(entrada) {
  const erros = {};
  if (!TIPOS_ATUALIZACAO.includes(entrada.tipo)) erros.tipo = 'Escolha se é uma observação ou uma intervenção.';
  const d = texto(entrada.descricao);
  if (!d) erros.descricao = 'Descreva o que foi observado ou feito.';
  else if (d.length < 3) erros.descricao = 'Detalhe um pouco mais (mínimo de 3 caracteres).';
  else if (d.length > 1000) erros.descricao = 'Use no máximo 1000 caracteres por registro.';
  return { valido: Object.keys(erros).length === 0, erros };
}

export function validarCorrecao(entrada) {
  const erros = {};
  if (texto(entrada.descricao).length < 3) erros.descricao = 'Escreva o texto corrigido.';
  if (texto(entrada.motivo).length < 5) erros.motivo = 'Explique por que o registro está sendo corrigido.';
  return { valido: Object.keys(erros).length === 0, erros };
}

// Conclusão da visita. `contexto`: intervenções já registradas na visita e pendências abertas da ocorrência.
export function validarConclusao(entrada, { intervencoesRegistradas = 0, abertas = [] } = {}) {
  const erros = {};
  if (entrada.houveIntervencao !== true && entrada.houveIntervencao !== false) {
    erros.houveIntervencao = 'Informe se houve intervenção nesta visita.';
  } else if (entrada.houveIntervencao) {
    if (intervencoesRegistradas === 0 && texto(entrada.intervencao).length < 5) {
      erros.intervencao = 'Descreva a intervenção realizada (nenhuma foi registrada durante a visita).';
    }
  } else {
    if (intervencoesRegistradas > 0) erros.houveIntervencao = 'Há intervenções registradas nesta visita. Marque que houve intervenção.';
    else if (texto(entrada.motivoSemIntervencao).length < 5) erros.motivoSemIntervencao = 'Explique por que não houve intervenção.';
  }

  const resultado = resultadoPorCodigo[entrada.resultCode];
  if (!resultado) erros.resultCode = 'Escolha a categoria do resultado observado.';
  if (texto(entrada.resultado).length < 5) erros.resultado = 'Descreva o resultado imediato observado.';

  if (entrada.temPendencia !== true && entrada.temPendencia !== false) {
    erros.temPendencia = 'Confirme se ficou alguma pendência.';
  } else if (entrada.temPendencia === false) {
    if (abertas.length > 0) {
      erros.temPendencia = abertas.length === 1
        ? 'Há 1 pendência aberta nesta ocorrência. Conclua-a nesta visita ou mantenha a visita com pendência.'
        : `Há ${abertas.length} pendências abertas nesta ocorrência. Conclua-as nesta visita ou mantenha a visita com pendência.`;
    } else if (resultado && !resultado.permiteEncerrar) {
      erros.temPendencia = `Com o resultado "${resultado.rotulo}", registre o próximo passo necessário como pendência.`;
    }
  } else {
    const nova = texto(entrada.novaPendencia);
    if (!nova && abertas.length === 0) erros.novaPendencia = 'Descreva o próximo passo necessário.';
    else if (nova && nova.length < 10) erros.novaPendencia = 'Descreva o próximo passo de forma concreta (mínimo de 10 caracteres).';
  }
  return { valido: Object.keys(erros).length === 0, erros };
}

// Resolver é uma ação separada, só depois de uma visita concluída sem pendência e com resultado compatível.
export function motivoParaNaoResolver(ocorrencia, { visitas, pendencias, esperas }) {
  if (!ocorrencia) return 'Ocorrência não encontrada.';
  if (ocorrencia.status === 'Resolvida') return 'A ocorrência já está resolvida.';
  const daOcorrencia = visitas.filter((v) => v.occurrenceId === ocorrencia.id);
  if (daOcorrencia.some((v) => v.status === 'Em andamento')) return 'Há uma visita em andamento. Conclua-a antes de resolver.';
  if (daOcorrencia.some((v) => esperaAberta(esperas, v.id))) return 'Há uma espera aberta. Encerre-a antes de resolver.';
  if (pendenciasAbertas(pendencias, ocorrencia.id).length > 0) return 'Há pendência aberta. Conclua as pendências antes de resolver.';
  const concluidas = daOcorrencia.filter((v) => v.status === 'Concluída' || v.status === 'Concluída com pendência')
    .sort((a, b) => (a.endedAt || '').localeCompare(b.endedAt || ''));
  if (concluidas.length === 0) return 'É preciso ao menos uma visita concluída.';
  const ultima = concluidas[concluidas.length - 1];
  if (!resultadoPorCodigo[ultima.resultCode]?.permiteEncerrar) {
    return 'O último resultado registrado não permite resolver (é preciso "Restabelecido na verificação" ou "Relato não reproduzido na verificação").';
  }
  if (!texto(ultima.immediateResult)) return 'O resultado observado da última visita não foi descrito.';
  if (ocorrencia.status !== 'Aguardando encerramento') return 'Só é possível resolver uma ocorrência em “Aguardando encerramento”.';
  return null;
}

export function duracaoMinutos(inicio, fim) {
  return Math.max(0, Math.round((new Date(fim) - new Date(inicio)) / 60_000));
}
export function formatarDuracao(minutos) {
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60), m = minutos % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
