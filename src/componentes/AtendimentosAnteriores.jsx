import { useState } from 'react';
import { resultadoPorCodigo } from '../regras/atendimento.js';
import { descreverRelato, GRUPOS, REFERENCIA_INTERVALO } from '../regras/tecnico.js';
import { formatarIntervalo } from '../regras/replay.js';
import { formatarData } from '../regras/datas.js';
import { SeloSituacao } from './Selos.jsx';

// "Atendimentos anteriores que podem ajudar": registros do MESMO equipamento abertos antes do caso atual,
// na ordem factual de obterAtendimentosAnteriores. Cada um mostra o motivo, o que foi feito, o resultado
// e o que aconteceu depois. Ausência continua ausência; "pode ajudar" não é reincidência confirmada.
export default function AtendimentosAnteriores({ dados, limite = 3, compacto = false, aoAbrirReplay, aoComparar, aoVerHistorico }) {
  const [todos, setTodos] = useState(false);
  if (!dados) return <p className="texto-apoio">Carregando os atendimentos anteriores…</p>;
  const { itens, equipamento, ocorrencia: atual } = dados;
  // O registro mais recente do equipamento fica sempre visível, mesmo fora dos primeiros da ordem.
  const visiveis = todos ? itens : [...itens.slice(0, limite), ...itens.slice(limite).filter((i) => i.maisRecente)];
  const comPendenciaAberta = itens.filter((i) => i.pendencias.some((p) => p.estado === 'Aberta'));

  return (
    <section className={`anteriores ${compacto ? 'compacto' : ''}`} aria-labelledby={`anteriores-${atual.id}`}>
      <div className="anteriores-topo">
        <h3 id={`anteriores-${atual.id}`}><i className="bi bi-clock-history" aria-hidden="true" /> Atendimentos anteriores que podem ajudar</h3>
        <p className="texto-apoio mb-0">
          {itens.length === 0
            ? `Nenhum registro anterior do ${equipamento?.code ?? 'equipamento'}.`
            : `${itens.length === 1 ? '1 registro' : `${itens.length} registros`} do ${equipamento?.code}. Pertinência não é reincidência confirmada.`}
        </p>
      </div>
      {comPendenciaAberta.length > 0 && (
        <div className="pendencias-anteriores" role="note">
          <i className="bi bi-hourglass-split" aria-hidden="true" />
          <div>
            <strong>Pendência aberta em atendimento anterior deste equipamento</strong>
            {comPendenciaAberta.map((i) => i.pendencias.filter((p) => p.estado === 'Aberta').map((p) => (
              <span key={`${i.ocorrencia.id}-${p.id || p.texto}`} className="d-block">{i.ocorrencia.code}: {p.texto}</span>
            )))}
          </div>
        </div>
      )}
      {itens.length === 0 ? (
        <p className="contexto-vazio">Sem atendimentos anteriores registrados para o {equipamento?.code} nestes dados. Este é o primeiro registro deste equipamento.</p>
      ) : (
        <ol className="lista-anteriores">
          {visiveis.map((item) => (
            <CartaoAnterior key={item.ocorrencia.id} item={item} atualId={atual.id} compacto={compacto}
              aoAbrirReplay={aoAbrirReplay} aoComparar={aoComparar} />
          ))}
        </ol>
      )}
      <div className="anteriores-rodape">
        {itens.length > limite && (
          <button type="button" className="btn-link-inline" onClick={() => setTodos((t) => !t)} aria-expanded={todos}>
            {todos ? 'Mostrar só os principais' : `Mostrar todos os ${itens.length} registros anteriores`}
          </button>
        )}
        {equipamento && aoVerHistorico && (
          <button type="button" className="btn-link-inline" onClick={() => aoVerHistorico(equipamento.id)}>
            Histórico completo do {equipamento.code}
          </button>
        )}
      </div>
    </section>
  );
}

function textoIntervencao(v) {
  if (v.interventionPerformed === false) return <>Sem intervenção. Motivo: {v.noInterventionReason || 'não informado'}</>;
  return v.intervention || <span className="ausente">Sem registro de intervenção</span>;
}

function CartaoAnterior({ item, atualId, compacto, aoAbrirReplay, aoComparar }) {
  const { ocorrencia: o, visitas, posteriores, pendencias, motivos, grupo } = item;
  // Novo relato no equipamento depois deste registro, quando não há vínculo confirmado entre os dois.
  const novoRelato = item.proximoRelato && !item.proximoRelato.vinculado ? item.proximoRelato : null;
  return (
    <li className={`anterior grupo-${grupo} ${item.maisRecente ? 'mais-recente' : ''}`} data-codigo={o.code}>
      <div className="anterior-topo">
        <span className="codigo">{o.code}</span>
        <span className="texto-apoio">aberta em {formatarData(o.createdAt)}</span>
        <SeloSituacao status={o.status} />
        <span className={`anterior-grupo g${grupo}`}>{GRUPOS[grupo]}</span>
      </div>
      <ul className="motivos" aria-label="Por que este registro aparece">
        {motivos.map((m) => <li key={m}>{m}</li>)}
      </ul>
      <p className="anterior-relato"><span className="rotulo-tipo">Problema relatado</span> <strong>{o.summary}</strong>
        {!compacto && <span className="d-block texto-apoio">{o.description}</span>}</p>
      {visitas.length === 0 ? (
        <p className="ausente mb-2">Sem registro de visita ou intervenção.</p>
      ) : (
        <ul className="anterior-visitas">
          {visitas.map((v, i) => {
            const resultado = resultadoPorCodigo[v.resultCode];
            return (
              <li key={v.id}>
                <p className="anterior-quem"><i className="bi bi-person" aria-hidden="true" /> {visitas.length > 1 ? `Visita ${i + 1} · ` : ''}{v.tecnico?.name || 'técnico não informado'} · {formatarData(v.startedAt)}</p>
                <dl className="anterior-dados">
                  <div><dt>O que foi feito</dt><dd>{v.status === 'Em andamento' ? <span className="texto-apoio">Visita em andamento</span> : textoIntervencao(v)}</dd></div>
                  <div>
                    <dt>Resultado observado</dt>
                    <dd className={v.immediateResult || resultado ? '' : 'ausente'}>
                      {resultado && <strong>{resultado.rotulo}. </strong>}
                      {v.immediateResult || (v.status === 'Em andamento' ? 'Ainda não registrado' : !resultado && 'Não informado')}
                    </dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
      )}
      {o.status !== 'Resolvida' && (
        <p className="anterior-linha"><span className="rotulo-tipo">Situação hoje</span>{' '}
          {o.status === 'Pendente' ? 'Pendente: a visita foi concluída, mas a ocorrência não foi resolvida (há pendência).'
            : o.status === 'Aguardando encerramento' ? 'Aguardando encerramento: visita concluída, resolução ainda não confirmada.'
              : `${o.status}: atendimento ainda em andamento.`}
        </p>
      )}
      {pendencias.length > 0 && (
        <p className="anterior-linha"><span className="rotulo-tipo">Pendência</span>{' '}
          {pendencias.map((p, i) => (
            <span key={p.id || i} className="d-block">{p.estado}: {p.texto}{p.nota ? ` · Conclusão: ${p.nota}` : ''}</span>
          ))}
        </p>
      )}
      <p className="anterior-linha"><span className="rotulo-tipo">Depois</span>{' '}
        {posteriores.length === 0 && !novoRelato && <span className="texto-apoio">Nenhuma ocorrência posterior registrada neste equipamento.</span>}
        {posteriores.map(({ vinculo, ocorrencia: depois }) => (
          <span key={vinculo.id} className="d-block">
            Retorno confirmado em {depois.code}{depois.id === atualId ? ' (o caso atual)' : ''} · {vinculo.confirmedBy}, {formatarData(vinculo.confirmedAt)}
          </span>
        ))}
        {novoRelato && (
          <span className="d-block novo-relato">
            Novo relato no mesmo equipamento: {novoRelato.ocorrencia.code}{novoRelato.ocorrenciaId === atualId ? ' (o caso atual)' : ''}
            {' '}· {descreverRelato(novoRelato.ocorrencia.category)}, {formatarIntervalo(novoRelato.minutos)} depois {REFERENCIA_INTERVALO[novoRelato.referencia]}
            {!novoRelato.resolvidaAntes && ` (${o.code} ainda não estava resolvida)`}.
            <span className="d-block texto-apoio">Sem vínculo confirmado: isso não indica, por si só, que a intervenção anterior falhou.</span>
          </span>
        )}
      </p>
      <div className="anterior-acoes">
        <button type="button" className="btn btn-contorno btn-sm" onClick={() => aoAbrirReplay(o.id)}>
          <i className="bi bi-play-circle me-1" aria-hidden="true" />Abrir REPLAY de {o.code}
        </button>
        <button type="button" className="btn btn-contorno btn-sm" onClick={() => aoComparar(o.id, atualId)}>
          <i className="bi bi-layout-split me-1" aria-hidden="true" />Comparar com o caso atual
        </button>
      </div>
    </li>
  );
}
