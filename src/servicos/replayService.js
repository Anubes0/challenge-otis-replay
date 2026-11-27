// Serviço de dados do REPLAY. As telas só conversam com estas funções assíncronas.
// No bloco de API, troque a implementação local por chamadas HTTP com os mesmos nomes e retornos;
// os componentes não precisam mudar. Aqui NÃO há rede: tudo fica no armazenamento deste navegador.
import { gerarExemplos, VERSAO_DADOS } from '../dados/exemplos.js';
import { criarArmazenamentoLocal, ErroArmazenamento } from './armazenamento.js';
import { migrarDados } from './migracoes.js';
import { estaAtiva, formatarCodigo, validarNovaOcorrencia } from '../regras/ocorrencias.js';
import {
  compararEventos, esperaAberta, motivoParaNaoEncaminhar, motivoParaNaoIniciarVisita, motivoParaNaoResolver,
  pendenciasAbertas, resultadoPorCodigo, TIPOS_CORRIGIVEIS, validarAtualizacao, validarConclusao, validarCorrecao, visitaEmAndamento,
} from '../regras/atendimento.js';
import { validarEvidencia } from '../regras/evidencias.js';
import { montarItensReplay, estadoNoPonto } from '../regras/replay.js';
import {
  antecedenteAtivo, classificarCandidatas, estadoDoVinculo, validarInvalidacao, validarNovoVinculo, vinculoAtivo,
} from '../regras/reincidencia.js';
import { resumirParaComparacao } from '../regras/comparacao.js';
import { calcularIndicadores } from '../regras/gestao.js';
import { atendimentosDoTecnico, ordenarPorRelevancia, proximoRelato, TECNICO_PADRAO } from '../regras/tecnico.js';

export class ErroValidacao extends Error {
  constructor(erros) {
    super('Há campos a corrigir.');
    this.name = 'ErroValidacao';
    this.erros = erros;
  }
}
export class ErroRegra extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroRegra';
  }
}
export { ErroArmazenamento };

const copia = (v) => structuredClone(v);
const AUTOR_DEMO = 'Operação (demonstração)';
// Cenário de demonstração da visão do técnico: Rafael com um caso ativo no AUR-02, que tem histórico.
const CENARIO = { tecnicoId: TECNICO_PADRAO, equipmentId: 'eq-aur-02' };
const texto = (v) => (typeof v === 'string' ? v.trim() : '');

export function criarServicoReplay({ armazenamento = criarArmazenamentoLocal(), agora = () => new Date(), novoId = () => crypto.randomUUID() } = {}) {
  // Exemplos só na primeira inicialização. Dados de versão anterior são migrados uma vez, com cópia
  // de segurança antes; se algo falhar, o conteúdo original continua como estava.
  function carregar() {
    const lido = armazenamento.ler();
    if (lido.estado === 'vazio') {
      const dados = gerarExemplos(agora());
      armazenamento.gravar(dados);
      return dados;
    }
    if (lido.dados.versao < VERSAO_DADOS) {
      armazenamento.guardarCopiaMigracao(lido.dados.versao);
      let migrados;
      try {
        migrados = migrarDados(lido.dados, VERSAO_DADOS).dados;
      } catch (e) {
        throw new ErroArmazenamento('migracao', `Não foi possível atualizar o formato dos dados salvos (${e.message}). Nada foi alterado.`, e);
      }
      armazenamento.gravar(migrados);
      return migrados;
    }
    return lido.dados;
  }

  // Aplica uma alteração sobre uma cópia e só considera feita depois de gravar com sucesso:
  // se a gravação falhar (por exemplo, armazenamento cheio), nada do que foi montado é mantido.
  function alterar(mudanca) {
    const dados = copia(carregar());
    const resultado = mudanca(dados);
    armazenamento.gravar(dados);
    return copia(resultado);
  }

  function novoEvento(dados, campos) {
    const evento = { id: novoId(), visitId: null, metadata: null, ...campos, seq: dados.sequenciaEventos };
    dados.sequenciaEventos += 1;
    dados.events.push(evento);
    return evento;
  }

  const obter = (lista, id, mensagem) => {
    const item = lista.find((x) => x.id === id);
    if (!item) throw new ErroRegra(mensagem);
    return item;
  };
  // Autoria declarada: o técnico gravado na visita, mesmo que o responsável mude depois.
  const autoriaDaVisita = (dados, visita) => `${dados.technicians.find((t) => t.id === visita.technicianId)?.name ?? 'Técnico'} (demonstração)`;
  const visitaAbertaParaRegistro = (dados, visitId) => {
    const visita = obter(dados.visits, visitId, 'Visita não encontrada.');
    if (visita.status !== 'Em andamento') throw new ErroRegra('Esta visita já foi concluída. Para ajustar um registro dela, use “Corrigir”.');
    return visita;
  };
  // Texto vigente de um registro: o da correção mais recente, se houver (o original continua salvo).
  const textoVigente = (dados, evento) => {
    const correcoes = dados.events.filter((e) => e.type === 'Correção' && e.metadata?.correctedEventId === evento.id).sort(compararEventos);
    return correcoes.length ? correcoes[correcoes.length - 1].description : evento.description;
  };

  // Pendências de uma ocorrência, separando o texto histórico das visitas (pendingAction) do
  // acompanhamento estruturado (pendingItems: Aberta ou Concluída).
  function resumirPendencias(dados, occurrenceId, visitas) {
    const itens = dados.pendingItems.filter((p) => p.occurrenceId === occurrenceId);
    const visitasComItem = new Set(itens.map((p) => p.createdVisitId));
    const historicas = visitas.filter((v) => v.pendingAction && !visitasComItem.has(v.id)).map((v) => ({
      origem: 'registro', estado: 'Registrada naquele atendimento', texto: v.pendingAction, visitId: v.id,
    }));
    const estruturadas = itens.map((p) => ({
      origem: 'acompanhamento', id: p.id, estado: p.status, texto: p.description, visitId: p.createdVisitId,
      concluidaEm: p.closedAt, nota: p.closureNote, concluidaNaVisitaId: p.closedVisitId,
    }));
    return [...historicas, ...estruturadas];
  }

  // Tudo o que pertence a uma ocorrência, na forma que as regras puras do REPLAY e da comparação esperam.
  function fontesDaOcorrencia(d, occurrenceId) {
    const ocorrencia = d.occurrences.find((o) => o.id === occurrenceId);
    if (!ocorrencia) return null;
    const visitas = d.visits.filter((v) => v.occurrenceId === occurrenceId);
    const idsVisitas = new Set(visitas.map((v) => v.id));
    const eventos = d.events.filter((e) => e.occurrenceId === occurrenceId);
    const idsEventos = new Set(eventos.map((e) => e.id));
    return {
      ocorrencia, visitas, eventos, tecnicos: d.technicians,
      pendencias: d.pendingItems.filter((p) => p.occurrenceId === occurrenceId),
      esperas: d.waitingPeriods.filter((w) => idsVisitas.has(w.visitId)),
      evidencias: d.attachments.filter((a) => idsEventos.has(a.eventId)),
      vinculos: d.recurrenceLinks.filter((l) => l.earlierOccurrenceId === occurrenceId || l.laterOccurrenceId === occurrenceId),
    };
  }

  const resumoCurto = (o) => (o ? {
    id: o.id, code: o.code, summary: o.summary, category: o.category, status: o.status, createdAt: o.createdAt, resolvedAt: o.resolvedAt ?? null,
  } : null);

  function replayDe(d, occurrenceId) {
    const fontes = fontesDaOcorrencia(d, occurrenceId);
    if (!fontes) return null;
    const equipamento = d.equipment.find((e) => e.id === fontes.ocorrencia.equipmentId) || null;
    const relacionadas = Object.fromEntries(fontes.vinculos.flatMap((l) => [l.earlierOccurrenceId, l.laterOccurrenceId])
      .filter((id) => id !== occurrenceId).map((id) => [id, resumoCurto(d.occurrences.find((o) => o.id === id))]));
    return {
      ...fontes, equipamento, predio: equipamento ? d.buildings.find((b) => b.id === equipamento.buildingId) || null : null,
      relacionadas, itens: montarItensReplay(fontes),
    };
  }

  function criarEm(dados, entrada) {
    const { valido, erros } = validarNovaOcorrencia(entrada, dados.equipment);
    if (!valido) throw new ErroValidacao(erros);
    const instante = agora().toISOString();
    const ocorrencia = {
      id: novoId(),
      code: formatarCodigo(dados.sequencia, instante),
      equipmentId: entrada.equipmentId,
      category: entrada.category,
      summary: entrada.summary.trim(),
      description: entrada.description.trim(),
      peopleTrappedReported: entrada.peopleTrappedReported,
      unwellReported: entrada.unwellReported,
      priority: entrada.priority,
      status: 'Aberta',
      technicianId: null,
      createdAt: instante,
      updatedAt: instante,
      resolvedAt: null,
    };
    dados.sequencia += 1;
    dados.occurrences.push(ocorrencia);
    novoEvento(dados, { occurrenceId: ocorrencia.id, type: 'Abertura', occurredAt: instante, actorLabel: AUTOR_DEMO, description: 'Ocorrência registrada.' });
    return ocorrencia;
  }

  function encaminharEm(dados, occurrenceId, technicianId) {
    const ocorrencia = dados.occurrences.find((o) => o.id === occurrenceId);
    const bloqueio = motivoParaNaoEncaminhar(ocorrencia, dados.visits);
    if (bloqueio) throw new ErroRegra(bloqueio);
    const tecnico = dados.technicians.find((t) => t.id === technicianId);
    if (!tecnico) throw new ErroRegra('Escolha um técnico da lista.');
    if (ocorrencia.technicianId === technicianId) throw new ErroRegra(`${tecnico.name} já é o responsável por esta ocorrência.`);

    const anterior = dados.technicians.find((t) => t.id === ocorrencia.technicianId) || null;
    const instante = agora().toISOString();
    ocorrencia.technicianId = technicianId;
    if (ocorrencia.status === 'Aberta') ocorrencia.status = 'Encaminhada';
    ocorrencia.updatedAt = instante;
    novoEvento(dados, {
      occurrenceId, type: anterior ? 'Reencaminhamento' : 'Encaminhamento', occurredAt: instante, actorLabel: AUTOR_DEMO,
      description: anterior ? `Responsável trocado de ${anterior.name} para ${tecnico.name}.` : `Encaminhada para ${tecnico.name}.`,
      metadata: { tecnicoAnteriorId: anterior?.id ?? null, tecnicoNovoId: technicianId },
    });
    return ocorrencia;
  }

  // Registros anteriores do mesmo equipamento (só os abertos antes da ocorrência atual), com o que se
  // sabe de cada um. Ausências ficam explícitas (null) para a tela dizer "Sem registro"/"Não informado".
  // Próximo relato no mesmo equipamento (fato do histórico; sem vínculo, não indica falha da intervenção).
  function relatoSeguinte(d, ocorrencia, doEquipamento) {
    const p = proximoRelato(ocorrencia, doEquipamento, d.visits, d.recurrenceLinks);
    return p ? { ...p, ocorrencia: resumoCurto(d.occurrences.find((o) => o.id === p.ocorrenciaId)) } : null;
  }

  function contextoDe(d, equipmentId, ocorrenciaAtualId) {
    const atual = d.occurrences.find((o) => o.id === ocorrenciaAtualId) || null;
    const todosDoEquipamento = d.occurrences.filter((o) => o.equipmentId === equipmentId);
    const doEquipamento = d.occurrences.filter((o) => o.equipmentId === equipmentId && o.id !== ocorrenciaAtualId);
    const anteriores = doEquipamento
      .filter((o) => !atual || o.createdAt < atual.createdAt)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const porId = Object.fromEntries(d.occurrences.map((o) => [o.id, o]));
    const tecnicos = Object.fromEntries(d.technicians.map((t) => [t.id, t]));

    const registros = anteriores.map((o) => {
      const visitas = d.visits.filter((v) => v.occurrenceId === o.id).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
      // Visão atual: só vínculos ativos contam como reincidência; os invalidados seguem acessíveis à parte.
      const posteriores = d.recurrenceLinks.filter((l) => l.earlierOccurrenceId === o.id && vinculoAtivo(l))
        .map((l) => ({ vinculo: l, ocorrencia: porId[l.laterOccurrenceId] })).filter((x) => x.ocorrencia);
      const vinculosInvalidados = d.recurrenceLinks.filter((l) => (l.earlierOccurrenceId === o.id || l.laterOccurrenceId === o.id) && !vinculoAtivo(l))
        .map((l) => ({ vinculo: l, ocorrencia: porId[l.earlierOccurrenceId === o.id ? l.laterOccurrenceId : l.earlierOccurrenceId] || null }));
      return {
        ocorrencia: o,
        visitas: visitas.map((v) => ({ ...v, tecnico: tecnicos[v.technicianId] || null })),
        posteriores,
        vinculosInvalidados,
        pendencias: resumirPendencias(d, o.id, visitas),
        proximoRelato: relatoSeguinte(d, o, todosDoEquipamento),
      };
    });
    const vinculoComAnterior = atual
      ? d.recurrenceLinks.filter((l) => l.laterOccurrenceId === atual.id && vinculoAtivo(l))
        .map((l) => ({ vinculo: l, ocorrencia: porId[l.earlierOccurrenceId] })).filter((x) => x.ocorrencia)
      : [];
    return { registros, vinculoComAnterior, ativasNoEquipamento: doEquipamento.filter(estaAtiva).length };
  }

  // O que a ação "Preparar cenário de Rafael" faria agora. Nunca toma um caso de outro técnico.
  function planoCenario(d) {
    const tecnico = d.technicians.find((t) => t.id === CENARIO.tecnicoId);
    const equipamento = d.equipment.find((e) => e.id === CENARIO.equipmentId);
    if (!tecnico || !equipamento) return { disponivel: false, acao: 'nenhuma', motivo: 'Os dados atuais não têm Rafael ou o AUR-02 dos exemplos.' };
    const doEquipamento = d.occurrences.filter((o) => o.equipmentId === equipamento.id);
    const anteriores = doEquipamento.filter((o) => !estaAtiva(o)).length;
    const ativas = doEquipamento.filter(estaAtiva).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const base = { disponivel: true, tecnico: tecnico.name, equipamento: equipamento.code, anteriores };
    const deRafael = ativas.find((o) => o.technicianId === tecnico.id);
    if (deRafael) return { ...base, acao: 'nenhuma', ocorrencia: resumoCurto(deRafael), mensagem: `${tecnico.name} já tem um caso ativo no ${equipamento.code} (${deRafael.code}).` };
    const semResponsavel = ativas.find((o) => !o.technicianId);
    if (semResponsavel) {
      return { ...base, acao: 'encaminhar', ocorrencia: resumoCurto(semResponsavel),
        mensagem: `${semResponsavel.code} (${equipamento.code}) está sem responsável e será encaminhada a ${tecnico.name}, com o evento de encaminhamento. Nada mais é alterado.` };
    }
    const deOutros = ativas.filter((o) => o.technicianId).map(resumoCurto);
    return { ...base, acao: 'criar', preservadas: deOutros,
      mensagem: `Será registrado um caso fictício novo no ${equipamento.code}, identificado como demonstração, e encaminhado a ${tecnico.name}.`
        + (deOutros.length ? ` ${deOutros.map((o) => o.code).join(', ')} continua${deOutros.length > 1 ? 'm' : ''} com o responsável atual.` : '') };
  }

  // Vínculo novo + um evento em cada ocorrência (sem tocar em situação, visitas ou resultados).
  function criarVinculo(dados, anterior, posterior, justificativa, instante, substituiId = null) {
    const vinculo = {
      id: novoId(), earlierOccurrenceId: anterior.id, laterOccurrenceId: posterior.id, confirmedBy: AUTOR_DEMO, confirmedAt: instante,
      reason: justificativa.trim(), status: 'Ativo', invalidatedAt: null, invalidatedBy: null, invalidationReason: null, replacesLinkId: substituiId,
    };
    dados.recurrenceLinks.push(vinculo);
    const acao = substituiId ? 'substituicao' : 'confirmacao';
    const comum = { type: 'Vínculo de reincidência', occurredAt: instante, actorLabel: AUTOR_DEMO };
    novoEvento(dados, {
      ...comum, occurrenceId: posterior.id, description: `Reincidência confirmada: retorno de ${anterior.code}. Justificativa: ${vinculo.reason}`,
      metadata: { linkId: vinculo.id, relatedOccurrenceId: anterior.id, relationshipAction: acao, papel: 'posterior', reason: vinculo.reason, replacesLinkId: substituiId },
    });
    novoEvento(dados, {
      ...comum, occurrenceId: anterior.id, description: `Reincidência confirmada: ${posterior.code} registrada como retorno desta ocorrência. Justificativa: ${vinculo.reason}`,
      metadata: { linkId: vinculo.id, relatedOccurrenceId: posterior.id, relationshipAction: acao, papel: 'anterior', reason: vinculo.reason, replacesLinkId: substituiId },
    });
    return vinculo;
  }

  // Invalidar não apaga: a confirmação original continua, com data, autoria e motivo da invalidação.
  function invalidar(dados, vinculo, motivo, instante) {
    Object.assign(vinculo, { status: 'Invalidado', invalidatedAt: instante, invalidatedBy: AUTOR_DEMO, invalidationReason: motivo.trim() });
    const anterior = dados.occurrences.find((o) => o.id === vinculo.earlierOccurrenceId);
    const posterior = dados.occurrences.find((o) => o.id === vinculo.laterOccurrenceId);
    for (const [aqui, outra, papel] of [[posterior, anterior, 'posterior'], [anterior, posterior, 'anterior']]) {
      if (!aqui) continue;
      novoEvento(dados, {
        occurrenceId: aqui.id, type: 'Invalidação de vínculo', occurredAt: instante, actorLabel: AUTOR_DEMO,
        description: `Vínculo de reincidência com ${outra?.code ?? 'ocorrência não encontrada'} invalidado. Motivo: ${vinculo.invalidationReason}`,
        metadata: { linkId: vinculo.id, relatedOccurrenceId: outra?.id ?? null, relationshipAction: 'invalidacao', papel, reason: vinculo.invalidationReason },
      });
    }
  }

  return {
    async listarPredios() { return copia(carregar().buildings); },
    async listarEquipamentos() { return copia(carregar().equipment); },
    async listarTecnicos() { return copia(carregar().technicians); },
    async listarOcorrencias() { return copia(carregar().occurrences); },

    async obterOcorrencia(id) {
      const o = carregar().occurrences.find((x) => x.id === id);
      return o ? copia(o) : null;
    },

    async listarVisitas(occurrenceId) {
      // sort estável: no mesmo instante, vale a ordem em que as visitas foram registradas
      return copia(carregar().visits.filter((v) => v.occurrenceId === occurrenceId)
        .sort((a, b) => a.startedAt.localeCompare(b.startedAt)));
    },

    async listarEventos(occurrenceId) {
      return copia(carregar().events.filter((e) => e.occurrenceId === occurrenceId).sort(compararEventos));
    },

    async informacoesDemonstracao() {
      const d = carregar();
      return { criadoEm: d.criadoEm, versao: d.versao };
    },

    // Indicadores de gestão (bloco 04). Consulta: nunca grava. Na API, vira um endpoint de leitura.
    async obterIndicadoresGestao() {
      const d = carregar();
      return copia(calcularIndicadores({
        ocorrencias: d.occurrences, visitas: d.visits, eventos: d.events, vinculos: d.recurrenceLinks, pendencias: d.pendingItems,
        equipamentos: d.equipment, predios: d.buildings, tecnicos: d.technicians,
      }, agora()));
    },

    async criarOcorrencia(entrada) {
      return alterar((dados) => criarEm(dados, entrada));
    },

    // Encaminhar e reencaminhar: o evento guarda o técnico anterior e o novo; nada é apagado.
    // A troca fica bloqueada enquanto houver visita em andamento.
    async encaminharOcorrencia(occurrenceId, technicianId) {
      return alterar((dados) => encaminharEm(dados, occurrenceId, technicianId));
    },

    // ------------------------------------------------------------ atendimento (bloco 02)
    async obterVisitaAtiva(occurrenceId) {
      const v = visitaEmAndamento(carregar().visits, occurrenceId);
      return v ? copia(v) : null;
    },

    async iniciarVisita(occurrenceId) {
      return alterar((dados) => {
        const ocorrencia = dados.occurrences.find((o) => o.id === occurrenceId);
        const bloqueio = motivoParaNaoIniciarVisita(ocorrencia, dados.visits);
        if (bloqueio) throw new ErroRegra(bloqueio);
        const instante = agora().toISOString();
        const retorno = dados.visits.some((v) => v.occurrenceId === occurrenceId);
        const visita = {
          id: novoId(), occurrenceId, technicianId: ocorrencia.technicianId, startedAt: instante, endedAt: null,
          status: 'Em andamento', observations: null, intervention: null, immediateResult: null, pendingAction: null,
          interventionPerformed: null, noInterventionReason: null, resultCode: null,
        };
        dados.visits.push(visita);
        ocorrencia.status = 'Em atendimento';
        ocorrencia.updatedAt = instante;
        const autor = autoriaDaVisita(dados, visita);
        novoEvento(dados, {
          occurrenceId, visitId: visita.id, type: 'Início de visita', occurredAt: instante, actorLabel: autor,
          description: `${retorno ? 'Retorno: visita' : 'Visita'} iniciada por ${autor.replace(' (demonstração)', '')}.`,
          metadata: { technicianId: visita.technicianId },
        });
        return visita;
      });
    },

    // Observação ou intervenção, com imagem opcional. Evento e anexo são gravados juntos ou nada é gravado.
    async registrarAtualizacaoVisita(visitId, entrada) {
      return alterar((dados) => {
        const visita = visitaAbertaParaRegistro(dados, visitId);
        const { valido, erros } = validarAtualizacao(entrada);
        if (!valido) throw new ErroValidacao(erros);
        const instante = agora().toISOString();
        let anexo = null;
        if (entrada.anexo) {
          const usado = dados.attachments.reduce((soma, a) => soma + a.originalSizeBytes, 0);
          const erroAnexo = validarEvidencia(entrada.anexo, usado);
          if (erroAnexo) throw new ErroValidacao({ anexo: erroAnexo });
          anexo = {
            id: novoId(), eventId: null, fileName: texto(entrada.anexo.fileName) || 'imagem', mimeType: entrada.anexo.mimeType,
            originalSizeBytes: entrada.anexo.originalSizeBytes, storedSizeBytes: entrada.anexo.dataUrl.length,
            dataUrl: entrada.anexo.dataUrl, createdAt: instante,
          };
        }
        const evento = novoEvento(dados, {
          occurrenceId: visita.occurrenceId, visitId, type: entrada.tipo, occurredAt: instante,
          actorLabel: autoriaDaVisita(dados, visita), description: entrada.descricao.trim(),
          metadata: anexo ? { attachmentIds: [anexo.id] } : null,
        });
        if (anexo) {
          anexo.eventId = evento.id;
          dados.attachments.push(anexo);
        }
        dados.occurrences.find((o) => o.id === visita.occurrenceId).updatedAt = instante;
        return evento;
      });
    },

    // Correção: novo evento que aponta para o original; o original não é editado nem apagado.
    async corrigirRegistro(eventId, entrada) {
      return alterar((dados) => {
        const original = obter(dados.events, eventId, 'Registro não encontrado.');
        if (!TIPOS_CORRIGIVEIS.includes(original.type)) throw new ErroRegra('Só observações e intervenções podem ser corrigidas neste bloco.');
        const { valido, erros } = validarCorrecao(entrada);
        if (!valido) throw new ErroValidacao(erros);
        const visita = original.visitId ? dados.visits.find((v) => v.id === original.visitId) : null;
        return novoEvento(dados, {
          occurrenceId: original.occurrenceId, visitId: original.visitId, type: 'Correção', occurredAt: agora().toISOString(),
          actorLabel: visita ? autoriaDaVisita(dados, visita) : AUTOR_DEMO, description: entrada.descricao.trim(),
          metadata: { correctedEventId: original.id, motivo: entrada.motivo.trim(), tipoCorrigido: original.type },
        });
      });
    },

    async iniciarEspera(visitId, motivo) {
      return alterar((dados) => {
        const visita = visitaAbertaParaRegistro(dados, visitId);
        if (esperaAberta(dados.waitingPeriods, visitId)) throw new ErroRegra('Já existe uma espera aberta nesta visita. Encerre-a antes de iniciar outra.');
        if (texto(motivo).length < 3) throw new ErroValidacao({ motivo: 'Informe o motivo da espera.' });
        const instante = agora().toISOString();
        const espera = { id: novoId(), visitId, reason: motivo.trim(), startedAt: instante, endedAt: null };
        dados.waitingPeriods.push(espera);
        novoEvento(dados, {
          occurrenceId: visita.occurrenceId, visitId, type: 'Início de espera', occurredAt: instante,
          actorLabel: autoriaDaVisita(dados, visita), description: `Espera iniciada: ${espera.reason}.`, metadata: { waitingPeriodId: espera.id },
        });
        return espera;
      });
    },

    async encerrarEspera(waitingPeriodId) {
      return alterar((dados) => {
        const espera = obter(dados.waitingPeriods, waitingPeriodId, 'Espera não encontrada.');
        if (espera.endedAt) throw new ErroRegra('Esta espera já foi encerrada.');
        const instante = agora().toISOString();
        if (instante < espera.startedAt) throw new ErroRegra('Não é possível encerrar uma espera antes do seu início.');
        const visita = dados.visits.find((v) => v.id === espera.visitId);
        espera.endedAt = instante;
        novoEvento(dados, {
          occurrenceId: visita.occurrenceId, visitId: visita.id, type: 'Fim de espera', occurredAt: instante,
          actorLabel: autoriaDaVisita(dados, visita), description: `Espera encerrada: ${espera.reason}.`, metadata: { waitingPeriodId: espera.id },
        });
        return espera;
      });
    },

    // Concluir a visita NÃO resolve a ocorrência: ela fica Pendente ou Aguardando encerramento.
    async concluirVisita(visitId, entrada) {
      return alterar((dados) => {
        const visita = obter(dados.visits, visitId, 'Visita não encontrada.');
        if (visita.status !== 'Em andamento') throw new ErroRegra('Esta visita já foi concluída.');
        const ocorrencia = dados.occurrences.find((o) => o.id === visita.occurrenceId);
        const daVisita = dados.events.filter((e) => e.visitId === visita.id).sort(compararEventos);
        const intervencoes = daVisita.filter((e) => e.type === 'Intervenção');
        const abertas = pendenciasAbertas(dados.pendingItems, ocorrencia.id);
        const { valido, erros } = validarConclusao(entrada, { intervencoesRegistradas: intervencoes.length, abertas });
        if (!valido) throw new ErroValidacao(erros);

        const instante = agora().toISOString();
        const autor = autoriaDaVisita(dados, visita);
        const espera = esperaAberta(dados.waitingPeriods, visita.id);
        if (espera) {
          espera.endedAt = instante;
          novoEvento(dados, {
            occurrenceId: ocorrencia.id, visitId, type: 'Fim de espera', occurredAt: instante, actorLabel: autor,
            description: `Espera encerrada na conclusão da visita: ${espera.reason}.`, metadata: { waitingPeriodId: espera.id, naConclusao: true },
          });
        }
        const intervencaoNaConclusao = entrada.houveIntervencao ? texto(entrada.intervencao) : '';
        if (intervencaoNaConclusao) {
          novoEvento(dados, {
            occurrenceId: ocorrencia.id, visitId, type: 'Intervenção', occurredAt: instante, actorLabel: autor,
            description: intervencaoNaConclusao, metadata: { registradaNaConclusao: true },
          });
        }
        let novoItem = null;
        if (entrada.temPendencia && texto(entrada.novaPendencia)) {
          novoItem = {
            id: novoId(), occurrenceId: ocorrencia.id, createdVisitId: visitId, description: texto(entrada.novaPendencia),
            status: 'Aberta', createdAt: instante, createdBy: autor, closedAt: null, closedVisitId: null, closureNote: null,
          };
          dados.pendingItems.push(novoItem);
        }
        const mantidas = entrada.temPendencia ? abertas.map((p) => p.id) : [];   // referenciadas, não duplicadas
        const textosIntervencao = [...intervencoes.map((e) => textoVigente(dados, e)), ...(intervencaoNaConclusao ? [intervencaoNaConclusao] : [])];
        const textosObservacao = daVisita.filter((e) => e.type === 'Observação').map((e) => textoVigente(dados, e));
        const resultado = resultadoPorCodigo[entrada.resultCode];
        // Resumos textuais do bloco 01 continuam preenchidos; a história detalhada está nos eventos.
        Object.assign(visita, {
          endedAt: instante,
          status: entrada.temPendencia ? 'Concluída com pendência' : 'Concluída',
          interventionPerformed: entrada.houveIntervencao,
          noInterventionReason: entrada.houveIntervencao ? null : texto(entrada.motivoSemIntervencao),
          resultCode: entrada.resultCode,
          immediateResult: texto(entrada.resultado),
          intervention: textosIntervencao.length ? textosIntervencao.join(' / ') : null,
          observations: textosObservacao.length ? textosObservacao.join(' / ') : null,
          pendingAction: novoItem ? novoItem.description : null,
        });
        ocorrencia.status = entrada.temPendencia ? 'Pendente' : 'Aguardando encerramento';
        ocorrencia.updatedAt = instante;
        novoEvento(dados, {
          occurrenceId: ocorrencia.id, visitId, type: 'Conclusão de visita', occurredAt: instante, actorLabel: autor,
          description: `${resultado.rotulo}. ${texto(entrada.resultado)}`,
          metadata: { resultCode: entrada.resultCode, novaPendenciaId: novoItem?.id ?? null, pendenciasMantidasIds: mantidas },
        });
        return visita;
      });
    },

    async listarPendencias(occurrenceId) {
      return copia(carregar().pendingItems.filter((p) => p.occurrenceId === occurrenceId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)));
    },

    // Concluir uma pendência registra o acompanhamento; o texto que a originou continua igual.
    async concluirPendencia(pendingItemId, visitId, nota) {
      return alterar((dados) => {
        const item = obter(dados.pendingItems, pendingItemId, 'Pendência não encontrada.');
        if (item.status !== 'Aberta') throw new ErroRegra('Esta pendência já foi concluída.');
        const visita = visitaAbertaParaRegistro(dados, visitId);
        if (visita.occurrenceId !== item.occurrenceId) throw new ErroRegra('A pendência pertence a outra ocorrência.');
        if (texto(nota).length < 5) throw new ErroValidacao({ nota: 'Registre como a pendência foi tratada.' });
        const instante = agora().toISOString();
        Object.assign(item, { status: 'Concluída', closedAt: instante, closedVisitId: visitId, closureNote: texto(nota) });
        novoEvento(dados, {
          occurrenceId: item.occurrenceId, visitId, type: 'Conclusão de pendência', occurredAt: instante,
          actorLabel: autoriaDaVisita(dados, visita), description: `Pendência concluída: “${item.description}”. ${texto(nota)}`,
          metadata: { pendingItemId: item.id },
        });
        return item;
      });
    },

    // Ação explícita e separada da conclusão da visita.
    async resolverOcorrencia(occurrenceId) {
      return alterar((dados) => {
        const ocorrencia = dados.occurrences.find((o) => o.id === occurrenceId);
        const bloqueio = motivoParaNaoResolver(ocorrencia, { visitas: dados.visits, pendencias: dados.pendingItems, esperas: dados.waitingPeriods });
        if (bloqueio) throw new ErroRegra(bloqueio);
        const ultima = dados.visits.filter((v) => v.occurrenceId === occurrenceId && v.endedAt).sort((a, b) => a.endedAt.localeCompare(b.endedAt)).pop();
        const instante = agora().toISOString();
        Object.assign(ocorrencia, { status: 'Resolvida', resolvedAt: instante, updatedAt: instante });
        novoEvento(dados, {
          occurrenceId, visitId: null, type: 'Resolução de ocorrência', occurredAt: instante, actorLabel: AUTOR_DEMO,
          description: `Ocorrência resolvida com base no resultado registrado na última visita: ${resultadoPorCodigo[ultima.resultCode].rotulo}. ${ultima.immediateResult}`,
          metadata: { visitaBaseId: ultima.id, resultCode: ultima.resultCode },
        });
        return ocorrencia;
      });
    },

    async listarEsperas(occurrenceId) {
      const d = carregar();
      const visitas = new Set(d.visits.filter((v) => v.occurrenceId === occurrenceId).map((v) => v.id));
      return copia(d.waitingPeriods.filter((w) => visitas.has(w.visitId)).sort((a, b) => a.startedAt.localeCompare(b.startedAt)));
    },

    async listarEvidencias(occurrenceId) {
      const d = carregar();
      const eventos = new Set(d.events.filter((e) => e.occurrenceId === occurrenceId).map((e) => e.id));
      return copia(d.attachments.filter((a) => eventos.has(a.eventId)));
    },

    async obterEvidencia(attachmentId) {
      const a = carregar().attachments.find((x) => x.id === attachmentId);
      return a ? copia(a) : null;
    },

    async usoDeImagens() {
      return carregar().attachments.reduce((soma, a) => soma + a.originalSizeBytes, 0);
    },

    // Contexto do equipamento para a ocorrência atual: registros anteriores e o que se sabe de cada um.
    async obterContextoEquipamento(equipmentId, ocorrenciaAtualId = null) {
      return copia(contextoDe(carregar(), equipmentId, ocorrenciaAtualId));
    },

    // ------------------------------------------------------------ visão do técnico (correção de foco)
    // Fila pessoal do técnico escolhido na demonstração (ativos e concluídos).
    async listarAtendimentosDoTecnico(tecnicoId) {
      const d = carregar();
      return copia(atendimentosDoTecnico(d.occurrences, d.visits, tecnicoId));
    },

    // Atendimentos anteriores do mesmo equipamento, na ordem factual de relevância, com o motivo de cada um.
    async obterAtendimentosAnteriores(occurrenceId) {
      const d = carregar();
      const atual = d.occurrences.find((o) => o.id === occurrenceId);
      if (!atual) return null;
      const contexto = contextoDe(d, atual.equipmentId, atual.id);
      const equipamento = d.equipment.find((e) => e.id === atual.equipmentId) || null;
      return copia({
        ocorrencia: resumoCurto(atual), equipamento, predio: equipamento ? d.buildings.find((b) => b.id === equipamento.buildingId) || null : null,
        itens: ordenarPorRelevancia(contexto, atual), vinculoComAnterior: contexto.vinculoComAnterior,
      });
    },

    // Técnico da visão de demonstração (preferência deste navegador; não é autenticação).
    async obterVisaoDemonstracao() {
      const d = carregar();
      const preferido = armazenamento.lerPreferencias?.().tecnicoId;
      const tecnico = d.technicians.find((t) => t.id === preferido) || d.technicians.find((t) => t.id === TECNICO_PADRAO) || d.technicians[0] || null;
      return { tecnicoId: tecnico?.id ?? null };
    },

    async definirTecnicoDemonstracao(tecnicoId) {
      const d = carregar();
      if (!d.technicians.some((t) => t.id === tecnicoId)) throw new ErroRegra('Técnico não encontrado.');
      armazenamento.gravarPreferencias?.({ ...(armazenamento.lerPreferencias?.() || {}), tecnicoId });
      return { tecnicoId };
    },

    async avaliarCenarioDemonstracao() {
      return copia(planoCenario(carregar()));
    },

    // Ação explícita e confirmada: encaminha um AUR-02 sem responsável ou cria um caso fictício identificado.
    // Repetir não duplica: com Rafael já tendo um caso ativo no AUR-02, nada é feito.
    async prepararCenarioDemonstracao() {
      return alterar((dados) => {
        const plano = planoCenario(dados);
        if (!plano.disponivel) throw new ErroRegra(plano.motivo);
        if (plano.acao === 'nenhuma') throw new ErroRegra(plano.mensagem);
        if (plano.acao === 'encaminhar') return { acao: 'encaminhar', ocorrencia: encaminharEm(dados, plano.ocorrencia.id, CENARIO.tecnicoId) };
        const equipamento = dados.equipment.find((e) => e.id === CENARIO.equipmentId);
        const nova = criarEm(dados, {
          buildingId: equipamento.buildingId, equipmentId: equipamento.id, category: 'Porta', priority: 'Alta',
          summary: 'Porta não fecha no térreo (caso fictício de demonstração)',
          description: 'Caso fictício criado pela ação “Preparar cenário de Rafael” para demonstrar a consulta aos atendimentos anteriores do AUR-02.',
          peopleTrappedReported: 'Não', unwellReported: 'Não informado',
        });
        return { acao: 'criar', ocorrencia: encaminharEm(dados, nova.id, CENARIO.tecnicoId) };
      });
    },

    // Pendências da própria ocorrência (texto histórico das visitas + acompanhamento estruturado).
    async resumoPendencias(occurrenceId) {
      const d = carregar();
      const visitas = d.visits.filter((v) => v.occurrenceId === occurrenceId);
      return copia(resumirPendencias(d, occurrenceId, visitas));
    },

    // ------------------------------------------------------------ REPLAY e reincidências (bloco 03)
    // Consultas: nada aqui grava dados nem acrescenta eventos.
    async obterReplayOcorrencia(occurrenceId) {
      const r = replayDe(carregar(), occurrenceId);
      return r ? copia(r) : null;
    },

    async obterEstadoNoPonto(occurrenceId, itemId) {
      const r = replayDe(carregar(), occurrenceId);
      if (!r) return null;
      const indice = r.itens.findIndex((i) => i.id === itemId);
      return indice < 0 ? null : copia(estadoNoPonto(r, r.itens, indice));
    },

    async obterHistoricoEquipamento(equipmentId) {
      const d = carregar();
      const equipamento = d.equipment.find((e) => e.id === equipmentId);
      if (!equipamento) return null;
      const porId = Object.fromEntries(d.occurrences.map((o) => [o.id, o]));
      const nome = (id) => d.technicians.find((t) => t.id === id)?.name ?? null;
      const doEquipamento = d.occurrences.filter((o) => o.equipmentId === equipmentId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const ocorrencias = doEquipamento
        .map((o, i) => {
          // relação com o relato anterior do mesmo equipamento (o intervalo é medido a partir dele)
          const anterior = doEquipamento[i - 1];
          const ligacao = anterior ? relatoSeguinte(d, anterior, doEquipamento) : null;
          const visitas = d.visits.filter((v) => v.occurrenceId === o.id).sort((a, b) => (a.startedAt || '').localeCompare(b.startedAt || ''));
          const comResultado = visitas.filter((v) => v.endedAt && (v.immediateResult || v.resultCode)).sort((a, b) => a.endedAt.localeCompare(b.endedAt)).at(-1);
          const vinculo = (l, outraId) => ({ vinculo: l, estado: estadoDoVinculo(l), outra: resumoCurto(porId[outraId]) });
          return {
            ocorrencia: o, responsavel: nome(o.technicianId),
            visitas: visitas.map((v, i) => ({ ...v, numero: i + 1, tecnico: nome(v.technicianId) })),
            resultadoDocumentado: comResultado
              ? { rotulo: resultadoPorCodigo[comResultado.resultCode]?.rotulo ?? null, texto: comResultado.immediateResult ?? null, visitId: comResultado.id }
              : null,
            classificacao: estaAtiva(o) ? 'ativa' : comResultado ? 'resolvida-com-resultado' : 'sem-resultado-informado',
            pendencias: resumirPendencias(d, o.id, visitas),
            antecedentes: d.recurrenceLinks.filter((l) => l.laterOccurrenceId === o.id).map((l) => vinculo(l, l.earlierOccurrenceId)),
            posteriores: d.recurrenceLinks.filter((l) => l.earlierOccurrenceId === o.id).map((l) => vinculo(l, l.laterOccurrenceId)),
            relatoAnterior: ligacao && ligacao.ocorrenciaId === o.id ? { ...ligacao, anterior: resumoCurto(anterior) } : null,
          };
        });
      return copia({ equipamento, predio: d.buildings.find((b) => b.id === equipamento.buildingId) || null, ocorrencias });
    },

    // Vínculos em que a ocorrência aparece, ativos e invalidados (a confirmação original nunca some).
    async listarVinculosOcorrencia(occurrenceId) {
      const d = carregar();
      const porId = Object.fromEntries(d.occurrences.map((o) => [o.id, o]));
      const item = (l, outraId) => ({ vinculo: l, estado: estadoDoVinculo(l), outra: resumoCurto(porId[outraId]) });
      return copia({
        antecedentes: d.recurrenceLinks.filter((l) => l.laterOccurrenceId === occurrenceId).map((l) => item(l, l.earlierOccurrenceId)),
        posteriores: d.recurrenceLinks.filter((l) => l.earlierOccurrenceId === occurrenceId).map((l) => item(l, l.laterOccurrenceId)),
      });
    },

    // Candidatas a antecedente de uma ocorrência, com os dados para revisão lado a lado.
    async listarCandidatasReincidencia(laterOccurrenceId, { ignorarVinculoId = null } = {}) {
      const d = carregar();
      const posterior = d.occurrences.find((o) => o.id === laterOccurrenceId);
      if (!posterior) throw new ErroRegra('Ocorrência não encontrada.');
      const { elegiveis, inelegiveis, semCandidatas } = classificarCandidatas(posterior, d.occurrences, d.recurrenceLinks, { ignorarVinculoId });
      const atual = antecedenteAtivo(d.recurrenceLinks, posterior.id);
      return copia({
        posterior: resumirParaComparacao(fontesDaOcorrencia(d, posterior.id)),
        atual: atual ? { vinculo: atual, outra: resumoCurto(d.occurrences.find((o) => o.id === atual.earlierOccurrenceId)) } : null,
        elegiveis: elegiveis.map((c) => ({ ...c, resumo: resumirParaComparacao(fontesDaOcorrencia(d, c.ocorrencia.id)) })),
        inelegiveis: inelegiveis.map((c) => ({ ocorrencia: resumoCurto(c.ocorrencia), motivo: c.motivo })),
        semCandidatas,
      });
    },

    // Confirmação humana com justificativa. Não reabre, não muda visitas nem resultados.
    async confirmarReincidencia({ earlierOccurrenceId, laterOccurrenceId, reason }) {
      return alterar((dados) => {
        const anterior = dados.occurrences.find((o) => o.id === earlierOccurrenceId);
        const posterior = dados.occurrences.find((o) => o.id === laterOccurrenceId);
        const { valido, erros } = validarNovoVinculo({ anterior, posterior, vinculos: dados.recurrenceLinks, justificativa: reason });
        if (!valido) throw new ErroValidacao(erros);
        return criarVinculo(dados, anterior, posterior, reason, agora().toISOString());
      });
    },

    async invalidarVinculo(linkId, motivo) {
      return alterar((dados) => {
        const vinculo = dados.recurrenceLinks.find((l) => l.id === linkId);
        const { valido, erros } = validarInvalidacao(vinculo, motivo);
        if (!valido) throw new ErroValidacao(erros);
        invalidar(dados, vinculo, motivo, agora().toISOString());
        return vinculo;
      });
    },

    // Troca de antecedente = invalidar o atual + criar o novo, validados antes e gravados juntos.
    async substituirVinculo(linkId, { earlierOccurrenceId, reason, motivo }) {
      return alterar((dados) => {
        const atual = dados.recurrenceLinks.find((l) => l.id === linkId);
        const invalidacao = validarInvalidacao(atual, motivo);
        const posterior = atual ? dados.occurrences.find((o) => o.id === atual.laterOccurrenceId) : null;
        const anterior = dados.occurrences.find((o) => o.id === earlierOccurrenceId);
        const novo = validarNovoVinculo({ anterior, posterior, vinculos: dados.recurrenceLinks, justificativa: reason, ignorarVinculoId: linkId });
        const erros = { ...novo.erros, ...invalidacao.erros };
        if (atual && earlierOccurrenceId === atual.earlierOccurrenceId) erros.anterior = 'Escolha um antecedente diferente do atual.';
        if (Object.keys(erros).length) throw new ErroValidacao(erros);
        const instante = agora().toISOString();
        invalidar(dados, atual, motivo, instante);
        const criado = criarVinculo(dados, anterior, posterior, reason, instante, atual.id);
        return { invalidado: atual, novo: criado };
      });
    },

    async compararOcorrencias(idA, idB) {
      const d = carregar();
      const a = d.occurrences.find((o) => o.id === idA);
      const b = d.occurrences.find((o) => o.id === idB);
      if (!a || !b) throw new ErroRegra('Ocorrência não encontrada.');
      if (a.id === b.id) throw new ErroRegra('Escolha duas ocorrências diferentes.');
      if (a.equipmentId !== b.equipmentId) throw new ErroRegra('A comparação é feita entre ocorrências do mesmo equipamento.');
      const [x, y] = [a, b].sort((p, q) => p.createdAt.localeCompare(q.createdAt));
      const equipamento = d.equipment.find((e) => e.id === a.equipmentId) || null;
      return copia({
        equipamento,
        anterior: resumirParaComparacao(fontesDaOcorrencia(d, x.id)),
        posterior: resumirParaComparacao(fontesDaOcorrencia(d, y.id)),
        vinculos: d.recurrenceLinks.filter((l) => [l.earlierOccurrenceId, l.laterOccurrenceId].sort().join() === [x.id, y.id].sort().join())
          .map((l) => ({ vinculo: l, estado: estadoDoVinculo(l) })),
      });
    },

    // Restaurar exemplos é uma ação explícita (com confirmação na tela). Guarda cópia do conteúdo atual.
    async restaurarExemplos() {
      armazenamento.guardarCopia();
      const dados = gerarExemplos(agora());
      armazenamento.gravar(dados);
      return { criadoEm: dados.criadoEm };
    },
  };
}

export const servicoReplay = typeof window !== 'undefined' ? criarServicoReplay() : null;
