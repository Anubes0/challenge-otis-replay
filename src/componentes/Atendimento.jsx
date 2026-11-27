import { resultadoPorCodigo, TIPOS_CORRIGIVEIS, duracaoMinutos, formatarDuracao } from '../regras/atendimento.js';
import { formatarTamanho } from '../regras/evidencias.js';
import { formatarData, formatarDataHora, formatarHora } from '../regras/datas.js';
import { SeloVisita } from './Selos.jsx';

// Peças de exibição do atendimento, usadas no detalhe da ocorrência e na página de atendimento.

export const ICONE_EVENTO = {
  Abertura: 'bi-plus-circle', Encaminhamento: 'bi-arrow-right-circle', Reencaminhamento: 'bi-arrow-left-right',
  'Início de visita': 'bi-play-circle', Observação: 'bi-eye', Intervenção: 'bi-wrench-adjustable',
  'Início de espera': 'bi-pause-circle', 'Fim de espera': 'bi-skip-end-circle', 'Conclusão de visita': 'bi-stop-circle',
  'Conclusão de pendência': 'bi-check2-square', Correção: 'bi-pencil-square', 'Resolução de ocorrência': 'bi-check2-circle',
  Resultado: 'bi-clipboard-check', Resolução: 'bi-check2-circle', 'Vínculo de reincidência': 'bi-link-45deg', 'Invalidação de vínculo': 'bi-x-octagon',
};

export const numerarVisitas = (visitas) => Object.fromEntries(visitas.map((v, i) => [v.id, i + 1]));

export function ResumoVisita({ visita, numero, tecnico }) {
  const resultado = resultadoPorCodigo[visita.resultCode];
  const emAndamento = visita.status === 'Em andamento';
  const semIntervencao = visita.interventionPerformed === false;
  return (
    <dl className="resumo-registro">
      <div className="resumo-visita-topo">
        <dt>{numero ? `Visita ${numero}${numero > 1 ? ' · retorno' : ''}` : 'Visita'}</dt>
        <dd>
          {formatarDataHora(visita.startedAt)} · {tecnico?.name || 'Técnico não informado'}
          {visita.endedAt && <span className="texto-apoio"> · {formatarDuracao(duracaoMinutos(visita.startedAt, visita.endedAt))}</span>}
          {visita.status && <> <SeloVisita status={visita.status} /></>}
        </dd>
      </div>
      {emAndamento ? (
        <div><dt>Situação</dt><dd>Em andamento: os registros aparecem na linha do atendimento.</dd></div>
      ) : (
        <>
          <div>
            <dt>{semIntervencao ? 'Sem intervenção' : 'Intervenção registrada'}</dt>
            <dd className={visita.intervention || semIntervencao ? '' : 'ausente'}>
              {semIntervencao ? `Motivo: ${visita.noInterventionReason}` : visita.intervention || 'Sem registro de intervenção'}
            </dd>
          </div>
          <div>
            <dt>Resultado imediato</dt>
            <dd className={visita.immediateResult ? '' : 'ausente'}>
              {resultado && <strong className="rotulo-resultado">{resultado.rotulo}. </strong>}
              {visita.immediateResult || 'Não informado'}
            </dd>
          </div>
          {visita.observations && <div><dt>Observado na visita</dt><dd>{visita.observations}</dd></div>}
          {visita.pendingAction && <div><dt>Próximo passo registrado</dt><dd className="pendente">{visita.pendingAction}</dd></div>}
        </>
      )}
    </dl>
  );
}

// Pendências: o texto de origem nunca some. "Registrada naquele atendimento" = texto histórico de uma
// visita antiga, sem acompanhamento estruturado.
export function ListaPendencias({ pendencias, numeros = {}, aoConcluir, podeConcluir = false }) {
  if (pendencias.length === 0) return <p className="texto-apoio mb-0">Nenhuma pendência registrada nesta ocorrência.</p>;
  return (
    <ul className="pendencias" role="list">
      {pendencias.map((p) => {
        const aberta = p.estado === 'Aberta';
        const concluida = p.estado === 'Concluída';
        return (
          <li key={p.id || `${p.visitId}-registro`} className={`pendencia ${aberta ? 'aberta' : concluida ? 'concluida' : 'historica'}`}>
            <span className="pendencia-estado">
              <i className={`bi ${aberta ? 'bi-hourglass-split' : concluida ? 'bi-check2-square' : 'bi-journal-text'}`} aria-hidden="true" />
              {aberta ? 'Aberta' : concluida ? 'Concluída' : 'Registrada naquele atendimento'}
            </span>
            <p className="pendencia-texto">{p.texto}</p>
            <p className="pendencia-origem">
              {numeros[p.visitId] ? `Registrada na visita ${numeros[p.visitId]}` : 'Registrada em visita anterior'}
              {concluida && <> · concluída em {formatarDataHora(p.concluidaEm)}{numeros[p.concluidaNaVisitaId] ? ` (visita ${numeros[p.concluidaNaVisitaId]})` : ''}</>}
            </p>
            {concluida && <p className="pendencia-nota"><strong>Nota:</strong> {p.nota}</p>}
            {aberta && aoConcluir && (
              podeConcluir
                ? <button type="button" className="btn btn-contorno btn-sm" onClick={() => aoConcluir(p)}>Concluir pendência…</button>
                : <p className="texto-apoio mb-0">Para concluir, inicie uma visita de retorno.</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// Linha do atendimento: ordem cronológica real. Correções aparecem como registros próprios e o original
// recebe a marca "corrigido", sem ser alterado.
export function LinhaDoTempo({ eventos, evidencias = [], aoCorrigir, aoVerImagem, vazio = 'Nenhum registro ainda.' }) {
  if (eventos.length === 0) return <p className="texto-apoio">{vazio}</p>;
  const porId = Object.fromEntries(eventos.map((e) => [e.id, e]));
  const anexos = Object.fromEntries(evidencias.map((a) => [a.id, a]));
  const correcoesDe = {};
  for (const e of eventos) if (e.type === 'Correção') (correcoesDe[e.metadata.correctedEventId] ||= []).push(e);

  return (
    <ol className="eventos linha-tempo">
      {eventos.map((e) => {
        const corrigido = correcoesDe[e.id];
        const alvo = e.type === 'Correção' ? porId[e.metadata?.correctedEventId] : null;
        const imagens = (e.metadata?.attachmentIds || []).map((id) => anexos[id]).filter(Boolean);
        return (
          <li key={e.id} className={`evento evento-${e.type === 'Correção' ? 'correcao' : 'normal'}`}>
            <time dateTime={e.occurredAt} title={formatarDataHora(e.occurredAt)}>{formatarDataHora(e.occurredAt)}</time>
            <span className="evento-tipo"><i className={`bi ${ICONE_EVENTO[e.type] || 'bi-dot'}`} aria-hidden="true" /> {e.type}</span>
            <span className="evento-desc">
              {e.type === 'Correção' && (
                <span className="evento-ref">
                  Corrige {(e.metadata?.tipoCorrigido || 'registro').toLowerCase()} das {alvo ? formatarHora(alvo.occurredAt) : '—'}. Texto corrigido:{' '}
                </span>
              )}
              {e.description}
              {e.type === 'Correção' && e.metadata?.motivo && <span className="evento-motivo">Motivo: {e.metadata.motivo}</span>}
              {corrigido && (
                <span className="evento-corrigido">
                  <i className="bi bi-pencil" aria-hidden="true" /> Corrigido às {corrigido.map((c) => formatarHora(c.occurredAt)).join(', ')}. O texto original foi mantido.
                </span>
              )}
              {imagens.length > 0 && (
                <span className="evento-imagens">
                  {imagens.map((a) => (
                    <button key={a.id} type="button" className="miniatura" onClick={() => aoVerImagem?.(a)} disabled={!aoVerImagem}
                      aria-label={`Ver imagem ${a.fileName} (${formatarTamanho(a.originalSizeBytes)})`}>
                      <img src={a.dataUrl} alt="" width="88" height="66" loading="lazy" />
                    </button>
                  ))}
                </span>
              )}
            </span>
            <span className="evento-autor">
              {e.actorLabel}
              {aoCorrigir && TIPOS_CORRIGIVEIS.includes(e.type) && (
                <button type="button" className="btn-link-inline btn-corrigir" onClick={() => aoCorrigir(e)}
                  aria-label={`Corrigir ${e.type.toLowerCase()} das ${formatarHora(e.occurredAt)}`}>Corrigir</button>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function VisualizadorImagem({ anexo }) {
  return (
    <figure className="visualizador">
      <img src={anexo.dataUrl} alt={`Imagem ilustrativa anexada: ${anexo.fileName}`} />
      <figcaption>
        <strong>{anexo.fileName}</strong> · {formatarTamanho(anexo.originalSizeBytes)} · anexada em {formatarData(anexo.createdAt)} às {formatarHora(anexo.createdAt)}
        <span className="d-block texto-apoio">Imagem de demonstração, salva somente neste navegador.</span>
      </figcaption>
    </figure>
  );
}
