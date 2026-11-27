import { useEffect, useMemo, useRef, useState } from 'react';
import { servicoReplay } from '../servicos/replayService.js';
import { CADENCIA_MS, VELOCIDADES, estadoNoPonto, formatarIntervalo, intervaloAnterior } from '../regras/replay.js';
import { formatarDataHora, formatarHora } from '../regras/datas.js';
import { formatarTamanho } from '../regras/evidencias.js';
import { SeloSituacao } from '../componentes/Selos.jsx';
import { ICONE_EVENTO, VisualizadorImagem } from '../componentes/Atendimento.jsx';
import Dialogo from '../componentes/Dialogo.jsx';

// REPLAY de uma ocorrência (#/replay/<id>): navegação pelos registros, não um vídeo. A posição e a
// reprodução são estado de leitura desta tela; nada disso grava dados nem cria eventos.
const rotuloVelocidade = (v) => `${String(v).replace('.', ',')}×`;

export default function PaginaReplay({ ocorrenciaId, versao, rotuloVoltar, aoVoltar, aoAbrirDetalhe, aoAbrirReplay }) {
  const [replay, setReplay] = useState(undefined);   // undefined = carregando; null = não encontrada
  const [erro, setErro] = useState(null);
  const [filtroVisita, setFiltroVisita] = useState('');   // '' = toda a ocorrência
  const [selId, setSelId] = useState(null);
  const [tocando, setTocando] = useState(false);
  const [velocidade, setVelocidade] = useState(1);
  const [imagem, setImagem] = useState(null);
  const [anuncio, setAnuncio] = useState('');
  const listaRef = useRef(null);
  const tituloRef = useRef(null);

  useEffect(() => {
    let ativo = true;
    servicoReplay.obterReplayOcorrencia(ocorrenciaId).then((r) => {
      if (!ativo) return;
      setReplay(r);
      setErro(null);
      setSelId((atual) => (r && r.itens.some((i) => i.id === atual) ? atual : r?.itens[0]?.id ?? null));
    }).catch((falha) => { if (ativo) setErro(falha); });
    return () => { ativo = false; };
  }, [ocorrenciaId, versao]);

  useEffect(() => { tituloRef.current?.focus(); }, [ocorrenciaId]);

  const visitasOrdenadas = useMemo(() => (replay ? [...replay.visitas].sort((a, b) => (a.startedAt || '').localeCompare(b.startedAt || '')) : []), [replay]);
  const numeroVisita = useMemo(() => Object.fromEntries(visitasOrdenadas.map((v, i) => [v.id, i + 1])), [visitasOrdenadas]);
  // O filtro só muda o que é exibido; a projeção sempre usa todos os registros até o ponto.
  const visiveis = useMemo(() => (!replay ? [] : filtroVisita ? replay.itens.filter((i) => i.visitId === filtroVisita) : replay.itens), [replay, filtroVisita]);
  const pos = visiveis.findIndex((i) => i.id === selId);
  const indiceGlobal = replay ? replay.itens.findIndex((i) => i.id === selId) : -1;
  const item = indiceGlobal >= 0 ? replay.itens[indiceGlobal] : null;
  const estado = useMemo(() => (replay && indiceGlobal >= 0 ? estadoNoPonto(replay, replay.itens, indiceGlobal) : null), [replay, indiceGlobal]);

  useEffect(() => { if (visiveis.length && pos < 0) setSelId(visiveis[0].id); }, [visiveis, pos]);

  const descrever = (i, p, total) => `Registro ${p + 1} de ${total}: ${i.label}, ${formatarDataHora(i.occurredAt)}.`;

  function irPara(p, { focar = false } = {}) {
    if (!visiveis.length) return;
    const alvo = Math.max(0, Math.min(visiveis.length - 1, p));
    setTocando(false);
    setSelId(visiveis[alvo].id);
    setAnuncio(descrever(visiveis[alvo], alvo, visiveis.length));
    if (focar) requestAnimationFrame(() => listaRef.current?.querySelector(`[data-item="${CSS.escape(visiveis[alvo].id)}"] button`)?.focus());
  }

  // Reprodução: um registro por vez, na cadência escolhida. Para no último; recomeçar é ação explícita.
  useEffect(() => {
    if (!tocando) return undefined;
    if (pos < 0 || pos >= visiveis.length - 1) {
      setTocando(false);
      setAnuncio('Fim dos registros. Reprodução encerrada.');
      return undefined;
    }
    const t = setTimeout(() => setSelId(visiveis[pos + 1].id), CADENCIA_MS / velocidade);
    return () => clearTimeout(t);
  }, [tocando, pos, visiveis, velocidade]);

  function alternarReproducao() {
    if (tocando) { setTocando(false); setAnuncio('Reprodução pausada.'); return; }
    if (pos >= visiveis.length - 1) setSelId(visiveis[0].id);
    setTocando(true);
    setAnuncio('Reprodução iniciada.');
  }

  // Mantém o registro ativo visível dentro da própria lista, sem rolar a página.
  useEffect(() => {
    const lista = listaRef.current;
    if (!lista || !selId || lista.scrollHeight <= lista.clientHeight) return;
    const el = lista.querySelector(`[data-item="${CSS.escape(selId)}"]`);
    if (!el) return;
    if (el.offsetTop < lista.scrollTop || el.offsetTop + el.offsetHeight > lista.scrollTop + lista.clientHeight) {
      const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      lista.scrollTo({ top: Math.max(0, el.offsetTop - lista.clientHeight / 3), behavior: reduzir ? 'auto' : 'smooth' });
    }
  }, [selId, filtroVisita]);

  function teclaNaLista(e) {
    const mapa = { ArrowDown: pos + 1, ArrowUp: pos - 1, Home: 0, End: visiveis.length - 1 };
    if (!(e.key in mapa)) return;
    e.preventDefault();
    irPara(mapa[e.key], { focar: true });
  }

  const abrirImagem = (anexo) => { setTocando(false); setImagem(anexo); };
  const anexoPorId = useMemo(() => Object.fromEntries((replay?.evidencias || []).map((a) => [a.id, a])), [replay]);

  if (erro) return <div className="estado-erro" role="alert"><h2>Não foi possível abrir o REPLAY</h2><p>{erro.message}</p></div>;
  if (replay === undefined) return <p className="texto-apoio py-4">Carregando o REPLAY…</p>;
  if (replay === null) return <EstadoNaoEncontrado aoVoltar={aoVoltar} rotuloVoltar={rotuloVoltar} />;

  const oc = replay.ocorrencia;
  const total = visiveis.length;
  const ultimo = total > 0 && pos === total - 1;
  const temMarcos = replay.itens.some((i) => i.derived);

  return (
    <article className="replay" aria-labelledby="replay-titulo">
      <button type="button" className="btn-voltar" onClick={aoVoltar}><i className="bi bi-arrow-left" aria-hidden="true" /> {rotuloVoltar}</button>
      <header className="replay-cabecalho">
        <div>
          <p className="detalhe-rotulo">REPLAY da ocorrência</p>
          <div className="detalhe-selos">
            <span className="codigo codigo-grande">{oc.code}</span>
            <span className="situacao-atual">Situação atual (hoje): <SeloSituacao status={oc.status} /></span>
          </div>
          <h2 id="replay-titulo" ref={tituloRef} tabIndex={-1}>{oc.summary}</h2>
          <p className="detalhe-local"><strong>{replay.equipamento?.code}</strong> · {replay.equipamento?.label} · {replay.predio?.name}</p>
        </div>
        <button type="button" className="btn btn-contorno" onClick={() => aoAbrirDetalhe(oc.id)}>Abrir detalhe</button>
      </header>
      <p className="replay-explica">
        O painel <strong>Contexto nessa etapa</strong> mostra só o que estava documentado até o registro escolhido.
        A reprodução não representa a duração real do trabalho.
      </p>
      {temMarcos && (
        <p className="nota-parcial"><i className="bi bi-info-circle" aria-hidden="true" /> Histórico parcial: alguns pontos são marcos derivados de datas gravadas nas fichas (tracejados na linha). Eles não são eventos originais.</p>
      )}

      <div className="replay-controles" role="toolbar" aria-label="Controles do REPLAY">
        <div className="grupo-botoes">
          <button type="button" className="btn-controle" onClick={() => irPara(0)} disabled={total <= 1 || pos === 0} aria-label="Primeiro registro"><i className="bi bi-skip-start-fill" aria-hidden="true" /></button>
          <button type="button" className="btn-controle" onClick={() => irPara(pos - 1)} disabled={total <= 1 || pos <= 0} aria-label="Registro anterior"><i className="bi bi-chevron-left" aria-hidden="true" /></button>
          <button type="button" className="btn-controle btn-tocar" onClick={alternarReproducao} disabled={total <= 1} aria-pressed={tocando}>
            <i className={`bi ${tocando ? 'bi-pause-fill' : 'bi-play-fill'}`} aria-hidden="true" />
            <span>{tocando ? 'Pausar' : ultimo ? 'Reproduzir do início' : 'Reproduzir'}</span>
          </button>
          <button type="button" className="btn-controle" onClick={() => irPara(pos + 1)} disabled={total <= 1 || ultimo} aria-label="Próximo registro"><i className="bi bi-chevron-right" aria-hidden="true" /></button>
          <button type="button" className="btn-controle" onClick={() => irPara(total - 1)} disabled={total <= 1 || ultimo} aria-label="Último registro"><i className="bi bi-skip-end-fill" aria-hidden="true" /></button>
        </div>
        <div className="posicao">
          <label htmlFor="replay-posicao" className="visually-hidden">Posição no REPLAY</label>
          <input id="replay-posicao" type="range" className="form-range" min={1} max={Math.max(1, total)} step={1} value={Math.max(1, pos + 1)}
            disabled={total <= 1} onChange={(e) => irPara(Number(e.target.value) - 1)}
            aria-valuetext={item && pos >= 0 ? descrever(item, pos, total) : 'Sem registros'} />
          <span className="posicao-texto" aria-hidden="true">{total ? `${pos + 1} de ${total}` : '0 de 0'}</span>
        </div>
        <div className="cadencia">
          <label htmlFor="replay-cadencia">Cadência</label>
          <select id="replay-cadencia" className="form-select form-select-sm" value={velocidade} onChange={(e) => setVelocidade(Number(e.target.value))}>
            {VELOCIDADES.map((v) => <option key={v} value={v}>{rotuloVelocidade(v)} · 1 registro a cada {String(CADENCIA_MS / v / 1000).replace('.', ',')} s</option>)}
          </select>
        </div>
        <div className="filtro-visita">
          <label htmlFor="replay-visita">Exibir</label>
          <select id="replay-visita" className="form-select form-select-sm" value={filtroVisita} onChange={(e) => { setTocando(false); setFiltroVisita(e.target.value); }}>
            <option value="">Toda a ocorrência</option>
            {visitasOrdenadas.map((v) => (
              <option key={v.id} value={v.id}>Visita {numeroVisita[v.id]} · {replay.tecnicos.find((t) => t.id === v.technicianId)?.name ?? 'técnico não informado'} · {formatarDataHora(v.startedAt)}</option>
            ))}
          </select>
        </div>
      </div>
      <p className="visually-hidden" aria-live="polite">{anuncio}</p>

      {total === 0 ? (
        <p className="contexto-vazio">Nenhum registro para exibir nesta seleção.</p>
      ) : (
        <div className="replay-grade">
          <section className="cartao replay-coluna-linha" aria-labelledby="linha-titulo">
            <h3 id="linha-titulo">Linha de acontecimentos {filtroVisita && <span className="texto-apoio">· Visita {numeroVisita[filtroVisita]}</span>}</h3>
            <p className="visually-hidden">Use as setas para cima e para baixo na lista para mudar de registro.</p>
            <div className="replay-linha" ref={listaRef}>
              <ol className="linha-replay" onKeyDown={teclaNaLista} aria-label="Registros da ocorrência">
                {visiveis.map((i, p) => {
                  const g = replay.itens.indexOf(i);
                  const ativo = i.id === selId;
                  const depois = g > indiceGlobal;
                  const intervalo = p > 0 ? intervaloAnterior(visiveis, p) : null;
                  return (
                    <li key={i.id} data-item={i.id} className={`ri ${ativo ? 'ativo' : ''} ${depois ? 'futuro' : ''} ${i.derived ? 'derivado' : ''}`}>
                      {intervalo >= 1 && <span className="ri-intervalo">{formatarIntervalo(intervalo)} sem registros</span>}
                      <button type="button" aria-current={ativo ? 'step' : undefined} tabIndex={ativo ? 0 : -1} onClick={() => irPara(p)}>
                        <span className="ri-marcador" aria-hidden="true" />
                        <span className="ri-topo">
                          <time dateTime={i.occurredAt}>{formatarDataHora(i.occurredAt)}</time>
                          {i.visitId && numeroVisita[i.visitId] && <span className="ri-visita">Visita {numeroVisita[i.visitId]}</span>}
                        </span>
                        <span className="ri-tipo"><i className={`bi ${ICONE_EVENTO[i.label] || 'bi-dot'}`} aria-hidden="true" /> {i.label}</span>
                        {i.derived && <span className="ri-origem">{i.origem} · marco derivado</span>}
                        <span className="ri-desc">{i.description}</span>
                        {depois && <span className="visually-hidden"> (depois do ponto selecionado)</span>}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>

          <div className="replay-paineis">
            {item && <PainelRegistro item={item} replay={replay} indice={indiceGlobal} pos={pos} total={total} estado={estado}
              numeroVisita={numeroVisita} anexoPorId={anexoPorId} aoVerImagem={abrirImagem} aoAbrirReplay={aoAbrirReplay} />}
            {estado && <PainelContexto estado={estado} replay={replay} anexoPorId={anexoPorId} aoVerImagem={abrirImagem} aoAbrirReplay={aoAbrirReplay} />}
          </div>
        </div>
      )}

      <Dialogo aberto={Boolean(imagem)} aoFechar={() => setImagem(null)} titulo="Imagem anexada" largura="lg">
        {imagem && <div><VisualizadorImagem anexo={imagem} /></div>}
      </Dialogo>
    </article>
  );
}

function EstadoNaoEncontrado({ aoVoltar, rotuloVoltar }) {
  return (
    <div className="estado-vazio">
      <h2>Ocorrência não encontrada</h2>
      <p>O endereço aponta para uma ocorrência que não existe nos dados deste navegador.</p>
      <button type="button" className="btn btn-contorno" onClick={aoVoltar}>{rotuloVoltar}</button>
    </div>
  );
}

function Miniaturas({ ids, anexoPorId, aoVerImagem }) {
  const anexos = ids.map((id) => anexoPorId[id]).filter(Boolean);
  if (!anexos.length) return null;
  return (
    <span className="evento-imagens">
      {anexos.map((a) => (
        <button key={a.id} type="button" className="miniatura" onClick={() => aoVerImagem(a)} aria-label={`Ver imagem ${a.fileName} (${formatarTamanho(a.originalSizeBytes)})`}>
          <img src={a.dataUrl} alt="" width="88" height="66" loading="lazy" />
        </button>
      ))}
    </span>
  );
}

// O registro selecionado, com a origem dele e o intervalo desde o registro anterior.
function PainelRegistro({ item, replay, indice, pos, total, estado, numeroVisita, anexoPorId, aoVerImagem, aoAbrirReplay }) {
  const intervalo = intervaloAnterior(replay.itens, indice);
  const e = item.evento;
  const corrigido = e?.type === 'Correção' ? replay.itens.find((i) => i.id === e.metadata?.correctedEventId) : null;
  const relacionada = e?.metadata?.relatedOccurrenceId ? replay.relacionadas[e.metadata.relatedOccurrenceId] : null;
  const vinculoMarco = item.linkId ? replay.vinculos.find((l) => l.id === item.linkId) : null;
  const outraDoMarco = vinculoMarco ? replay.relacionadas[vinculoMarco.earlierOccurrenceId === replay.ocorrencia.id ? vinculoMarco.laterOccurrenceId : vinculoMarco.earlierOccurrenceId] : null;
  const visitaDoPonto = item.visitId ? estado?.visitas.find((v) => v.visitId === item.visitId) : null;

  return (
    <section className="cartao painel-registro" aria-labelledby="registro-titulo">
      <p className="rotulo-pequeno mb-1">Registro selecionado · {pos + 1} de {total}{total !== replay.itens.length ? ` (${indice + 1} de ${replay.itens.length} na ocorrência)` : ''}</p>
      <h3 id="registro-titulo"><i className={`bi ${ICONE_EVENTO[item.label] || 'bi-dot'}`} aria-hidden="true" /> {item.label}
        {item.visitId && numeroVisita[item.visitId] && <span className="ri-visita ms-2">Visita {numeroVisita[item.visitId]}</span>}
      </h3>
      <p className="mb-2"><time dateTime={item.occurredAt}>{formatarDataHora(item.occurredAt)}</time>{item.actorLabel && <span className="texto-apoio"> · {item.actorLabel}</span>}</p>
      {item.derived ? (
        <p className="origem-registro derivado"><i className="bi bi-bookmark-dash" aria-hidden="true" /> Marco de consulta · {item.origem}. Derivado de uma data gravada; não é um evento original do histórico{item.ordemNaoDocumentada ? '. Há outro registro no mesmo horário e a ordem entre eles não está documentada' : ''}.</p>
      ) : (
        <p className="origem-registro"><i className="bi bi-journal-check" aria-hidden="true" /> Evento original do histórico{item.seq ? ` · registro nº ${item.seq}` : ''}.</p>
      )}
      <p className="registro-texto">{item.description || <span className="ausente">Sem descrição registrada.</span>}</p>

      {corrigido && (
        <dl className="resumo-registro mb-2">
          <div><dt>Registro corrigido · {corrigido.label} das {formatarHora(corrigido.occurredAt)}</dt><dd>{corrigido.description}</dd></div>
          <div><dt>Motivo da correção</dt><dd>{e.metadata?.motivo || 'Não informado'}</dd></div>
        </dl>
      )}
      {e?.metadata?.attachmentIds?.length > 0 && <Miniaturas ids={e.metadata.attachmentIds} anexoPorId={anexoPorId} aoVerImagem={aoVerImagem} />}
      {visitaDoPonto?.concluida && (item.label === 'Conclusão de visita') && (
        <dl className="resumo-registro mb-2">
          <div><dt>Resultado registrado</dt><dd className={visitaDoPonto.resultado?.texto || visitaDoPonto.resultado?.rotulo ? '' : 'ausente'}>
            {visitaDoPonto.resultado?.rotulo && <strong>{visitaDoPonto.resultado.rotulo}. </strong>}{visitaDoPonto.resultado?.texto || (!visitaDoPonto.resultado?.rotulo && 'Não informado no registro')}
          </dd></div>
          {visitaDoPonto.resumoFicha && (
            <div><dt>Intervenção na ficha</dt><dd className={visitaDoPonto.resumoFicha.intervencao ? '' : 'ausente'}>{visitaDoPonto.resumoFicha.intervencao || 'Não informada no registro'}</dd></div>
          )}
        </dl>
      )}
      {(relacionada || outraDoMarco) && (
        <p className="mb-2">Ocorrência relacionada: <button type="button" className="btn-link-inline" onClick={() => aoAbrirReplay((relacionada || outraDoMarco).id)}>
          {(relacionada || outraDoMarco).code} · abrir o REPLAY dela</button></p>
      )}
      {intervalo !== null && (
        <p className="intervalo-nota">
          <i className="bi bi-hourglass" aria-hidden="true" /> {intervalo < 1 ? 'Mesmo minuto do registro anterior.' : `${formatarIntervalo(intervalo)} desde o registro anterior. Não há registros nesse intervalo, o que não significa que ninguém trabalhou.`}
        </p>
      )}
    </section>
  );
}

const nenhum = (texto) => <p className="texto-apoio mb-0">{texto}</p>;

// Só o que estava documentado até o ponto selecionado.
function PainelContexto({ estado, replay, anexoPorId, aoVerImagem, aoAbrirReplay }) {
  const registros = [...estado.observacoes, ...estado.intervencoes].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  return (
    <section className="cartao painel-contexto" aria-labelledby="contexto-etapa-titulo">
      <h3 id="contexto-etapa-titulo">Contexto nessa etapa</h3>
      <p className="texto-apoio">Até {formatarDataHora(estado.instante)}. Informações registradas depois deste ponto não aparecem aqui.</p>
      <dl className="contexto-etapa">
        <div>
          <dt>Situação nessa etapa</dt>
          <dd>{estado.situacao ? <SeloSituacao status={estado.situacao} /> : <span className="ausente">Não documentada nessa etapa</span>}
            {estado.situacao && estado.origemSituacao === 'marco' && <span className="texto-apoio"> (pela data do cadastro)</span>}</dd>
        </div>
        <div>
          <dt>Responsável nessa etapa</dt>
          <dd>{estado.responsavel || (estado.responsavelSemRegistro ? <span className="ausente">Não documentado nessa etapa</span> : <span className="texto-apoio">Nenhum registrado até aqui</span>)}</dd>
        </div>
        <div>
          <dt>Visitas até aqui</dt>
          <dd>{estado.visitas.length === 0 ? nenhum('Nenhuma visita registrada até este ponto.') : (
            <ul className="lista-etapa">{estado.visitas.map((v) => (
              <li key={v.visitId}>
                <strong>Visita {v.numero}</strong> · {v.tecnico || 'técnico não informado'} · início {formatarDataHora(v.startedAt)}{v.origemInicio === 'marco' && ' (conforme ficha)'}
                {v.concluida
                  ? <span className="d-block">{v.status} em {formatarDataHora(v.endedAt)}{v.origemFim === 'marco' && ' (conforme ficha)'} · duração da visita {formatarIntervalo(v.duracaoMin)}</span>
                  : <span className="d-block pendente">Em andamento neste ponto · {formatarIntervalo(v.duracaoMin)} desde o início</span>}
                {v.semIntervencao && <span className="d-block">Sem intervenção. Motivo: {v.semIntervencao}</span>}
              </li>
            ))}</ul>
          )}</dd>
        </div>
        <div>
          <dt>Observações e intervenções até aqui</dt>
          <dd>{registros.length === 0 && !estado.visitas.some((v) => v.resumoFicha) ? nenhum('Nenhuma registrada até este ponto.') : (
            <ul className="lista-etapa">
              {registros.map((r) => (
                <li key={r.eventId}>
                  <span className="rotulo-tipo">{r.tipo}</span> {formatarHora(r.occurredAt)}{r.numeroVisita ? ` · visita ${r.numeroVisita}` : ''}: {r.textoNoPonto}
                  {r.correcoes.length > 0 && (
                    <details className="original">
                      <summary>Corrigido às {r.correcoes.map((c) => formatarHora(c.occurredAt)).join(', ')} · ver original e motivo</summary>
                      <p className="mb-1"><strong>Texto original:</strong> {r.original}</p>
                      {r.correcoes.map((c) => <p key={c.eventId} className="mb-1"><strong>Motivo:</strong> {c.motivo || 'Não informado'}</p>)}
                    </details>
                  )}
                  <Miniaturas ids={r.attachmentIds.filter((id) => estado.evidencias.includes(id))} anexoPorId={anexoPorId} aoVerImagem={aoVerImagem} />
                </li>
              ))}
              {estado.visitas.filter((v) => v.resumoFicha).map((v) => (
                <li key={`ficha-${v.visitId}`}>
                  <span className="rotulo-tipo">Ficha da visita {v.numero}</span>{' '}
                  {v.resumoFicha.intervencao ? `Intervenção: ${v.resumoFicha.intervencao}` : <span className="ausente">Intervenção não informada no registro</span>}
                  {v.resumoFicha.observacoes && <span className="d-block texto-apoio">Observado: {v.resumoFicha.observacoes}</span>}
                </li>
              ))}
            </ul>
          )}</dd>
        </div>
        <div>
          <dt>Resultado conhecido nessa etapa</dt>
          <dd>{estado.resultado
            ? <>{estado.resultado.rotulo && <strong>{estado.resultado.rotulo}. </strong>}{estado.resultado.texto || <span className="ausente">Descrição não informada</span>}</>
            : nenhum('Nenhum resultado registrado até este ponto.')}</dd>
        </div>
        <div>
          <dt>Pendências</dt>
          <dd>{estado.pendencias.length === 0 ? nenhum('Nenhuma pendência registrada até este ponto.') : (
            <ul className="lista-etapa">{estado.pendencias.map((p, i) => (
              <li key={p.id || `h-${i}`}>
                <span className={`rotulo-tipo ${p.estado === 'Aberta' ? 'pendente' : ''}`}>{p.estado}</span> {p.texto}
                {p.estado === 'Concluída' && <span className="d-block texto-apoio">Concluída em {formatarDataHora(p.concluidaEm)}{p.numeroVisitaConclusao ? ` (visita ${p.numeroVisitaConclusao})` : ''}: {p.nota}</span>}
              </li>
            ))}</ul>
          )}</dd>
        </div>
        <div>
          <dt>Esperas</dt>
          <dd>{estado.esperas.length === 0 ? nenhum('Nenhuma espera registrada até este ponto.') : (
            <ul className="lista-etapa">{estado.esperas.map((w) => (
              <li key={w.id}>
                {w.motivo} · desde {formatarHora(w.startedAt)}
                {w.aberta ? <span className="pendente"> · aberta neste ponto ({formatarIntervalo(w.duracaoMin)} até aqui)</span>
                  : <span> · encerrada às {formatarHora(w.endedAt)} ({formatarIntervalo(w.duracaoMin)} de espera registrada)</span>}
              </li>
            ))}</ul>
          )}</dd>
        </div>
        <div>
          <dt>Evidências até aqui</dt>
          <dd>{estado.evidencias.length === 0 ? nenhum('Nenhuma imagem anexada até este ponto.') : <Miniaturas ids={estado.evidencias} anexoPorId={anexoPorId} aoVerImagem={aoVerImagem} />}</dd>
        </div>
        <div>
          <dt>Vínculos de reincidência</dt>
          <dd>{estado.vinculos.length === 0 ? nenhum('Nenhum vínculo confirmado até este ponto.') : (
            <ul className="lista-etapa">{estado.vinculos.map((l) => {
              const outra = replay.relacionadas[l.outraId];
              return (
                <li key={l.id}>
                  <span className={`rotulo-tipo ${l.estado === 'Invalidado' ? 'texto-apoio' : ''}`}>{l.estado}</span>{' '}
                  {l.papel === 'posterior' ? 'Retorno de ' : 'Registrada como antecedente de '}
                  <button type="button" className="btn-link-inline" onClick={() => aoAbrirReplay(l.outraId)}>{outra?.code ?? 'ocorrência'}</button>
                  <span className="d-block texto-apoio">Confirmado por {l.confirmedBy || 'autoria não informada'} em {formatarDataHora(l.confirmedAt)}. Justificativa: {l.reason || 'não informada'}</span>
                  {l.estado === 'Invalidado' && <span className="d-block texto-apoio">Invalidado em {formatarDataHora(l.invalidatedAt)}. Motivo: {l.invalidationReason}</span>}
                </li>
              );
            })}</ul>
          )}</dd>
        </div>
      </dl>
      {estado.limitacoes.length > 0 && (
        <div className="limites-reconstrucao">
          <p className="rotulo-pequeno mb-1">Limites desta reconstrução</p>
          <ul className="mb-0">{estado.limitacoes.map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
