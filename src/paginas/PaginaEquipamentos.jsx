import { useEffect, useState } from 'react';
import { servicoReplay } from '../servicos/replayService.js';
import { estaAtiva } from '../regras/ocorrencias.js';
import { formatarData, formatarDataHora } from '../regras/datas.js';
import { formatarIntervalo } from '../regras/replay.js';
import { descreverRelato, REFERENCIA_INTERVALO } from '../regras/tecnico.js';
import { SeloSituacao } from '../componentes/Selos.jsx';

// Consulta de equipamentos (sem cadastro/edição). Escolher um equipamento mostra a história dele: as
// ocorrências em ordem cronológica, o que foi documentado em cada uma e os vínculos confirmados.
const CLASSIFICACAO = {
  ativa: ['Ocorrência ativa', 'ainda sem resultado definitivo'],
  'resolvida-com-resultado': ['Resolvida', 'com resultado observado registrado'],
  'sem-resultado-informado': ['Resolvida', 'resultado não informado no registro'],
};

export default function PaginaEquipamentos({
  dados, mapas, versao, equipamentoId, aoSelecionarEquipamento, aoAbrirNaOperacao, aoAbrirDetalhe, aoAbrirReplay, aoComparar,
  rotuloVoltar = null, aoVoltar,
}) {
  // equipamentoId vazio = nada escolhido ainda: em tela larga mostra o primeiro; no celular, a lista.
  const primeiroComHistorico = dados.equipamentos.find((e) => dados.ocorrencias.some((o) => o.equipmentId === e.id));
  const selecionadoId = equipamentoId || primeiroComHistorico?.id || dados.equipamentos[0]?.id || '';
  const selecionado = mapas.equipamentosPorId[selecionadoId];
  const ocorrenciasDe = (id) => dados.ocorrencias.filter((o) => o.equipmentId === id);
  const [historico, setHistorico] = useState(null);
  const [paraComparar, setParaComparar] = useState([]);

  useEffect(() => {
    let ativo = true;
    setParaComparar([]);
    if (!selecionadoId) return undefined;
    servicoReplay.obterHistoricoEquipamento(selecionadoId).then((h) => { if (ativo) setHistorico(h); });
    return () => { ativo = false; };
  }, [selecionadoId, versao]);

  const alternarComparacao = (id) => setParaComparar((lista) => (lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id].slice(-2)));
  const itens = historico?.equipamento.id === selecionadoId ? historico.ocorrencias : [];
  const codigo = (id) => itens.find((x) => x.ocorrencia.id === id)?.ocorrencia.code;

  return (
    <>
    {rotuloVoltar && (
      <button type="button" className="btn-voltar" onClick={aoVoltar}><i className="bi bi-arrow-left" aria-hidden="true" /> {rotuloVoltar}</button>
    )}
    <div className={`row g-0 area-trabalho ${equipamentoId ? 'mostrando-detalhe' : ''}`}>
      <div className="col-12 col-lg-5 col-xl-4 coluna-fila">
        {dados.predios.map((p) => (
          <section key={p.id} className="grupo-predio" aria-labelledby={`predio-${p.id}`}>
            <h2 id={`predio-${p.id}`} className="grupo-titulo">{p.name}</h2>
            <ul className="fila" role="list">
              {dados.equipamentos.filter((e) => e.buildingId === p.id).map((e) => {
                const todas = ocorrenciasDe(e.id);
                const ativas = todas.filter(estaAtiva).length;
                return (
                  <li key={e.id}>
                    <button type="button" className={`item-fila ${e.id === selecionadoId ? 'selecionado' : ''}`}
                      aria-current={e.id === selecionadoId ? 'true' : undefined} onClick={() => { aoSelecionarEquipamento(e.id); window.scrollTo({ top: 0 }); }}>
                      <span className="item-topo"><span className="codigo">{e.code}</span></span>
                      <span className="item-resumo">{e.label}</span>
                      <span className="item-rodape">
                        <span>{todas.length === 0 ? 'Sem registros' : `${todas.length} ${todas.length === 1 ? 'registro' : 'registros'}`}</span>
                        {ativas > 0 && <span className="pendente">{ativas} {ativas === 1 ? 'ativa' : 'ativas'}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <div className="col-12 col-lg-7 col-xl-8 coluna-detalhe">
        {selecionado && (
          <article className="detalhe" aria-labelledby="equip-titulo">
            <button type="button" className="btn-voltar d-lg-none" onClick={() => aoSelecionarEquipamento('')}>
              <i className="bi bi-arrow-left" aria-hidden="true" /> Voltar para os equipamentos
            </button>
            <header className="detalhe-cabecalho">
              <p className="detalhe-rotulo">Equipamento</p>
              <div className="detalhe-selos"><span className="codigo codigo-grande">{selecionado.code}</span></div>
              <h2 id="equip-titulo">{selecionado.label}</h2>
              <p className="detalhe-local">{mapas.prediosPorId[selecionado.buildingId]?.name} · {mapas.prediosPorId[selecionado.buildingId]?.address}</p>
            </header>
            <section className="detalhe-bloco" aria-labelledby="equip-ocs">
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                <h3 id="equip-ocs" className="mb-0">Histórico do equipamento</h3>
                {itens.length > 0 && (
                  <button type="button" className="btn btn-contorno" onClick={() => aoAbrirNaOperacao(selecionado.id, itens.at(-1).ocorrencia.id)}>
                    Ver na operação
                  </button>
                )}
              </div>
              {itens.length > 0 && <p className="texto-apoio">Da ocorrência mais antiga para a mais recente. Marque duas para comparar.</p>}
              {!historico ? <p className="texto-apoio">Carregando…</p> : itens.length === 0 ? (
                <p className="contexto-vazio">Sem ocorrências registradas para este equipamento.</p>
              ) : (
                <ol className="historico-equipamento">
                  {itens.map((h) => {
                    const o = h.ocorrencia;
                    const [rotulo, detalhePadrao] = CLASSIFICACAO[h.classificacao];
                    // Ativa com visita já concluída: há resultado de visita, mas a ocorrência não foi resolvida.
                    const detalhe = h.classificacao === 'ativa' && h.resultadoDocumentado ? 'visita concluída, ainda não resolvida' : detalhePadrao;
                    const antecedente = h.antecedentes.find((x) => x.estado === 'Ativo');
                    const invalidados = [...h.antecedentes, ...h.posteriores].filter((x) => x.estado === 'Invalidado');
                    const marcada = paraComparar.includes(o.id);
                    return (
                      <li key={o.id} className={`hist-item hist-${h.classificacao}`}>
                        {!antecedente && h.relatoAnterior && !h.relatoAnterior.vinculado && (
                          <p className="hist-retorno">
                            <i className="bi bi-arrow-repeat" aria-hidden="true" /> Novo {descreverRelato(o.category)} no {selecionado.code},
                            {' '}{formatarIntervalo(h.relatoAnterior.minutos)} depois {REFERENCIA_INTERVALO[h.relatoAnterior.referencia]} de {h.relatoAnterior.anterior.code}
                            {!h.relatoAnterior.resolvidaAntes && ` (${h.relatoAnterior.anterior.code} ainda não estava resolvida)`}.
                            <span className="d-block texto-apoio">Sem vínculo confirmado: isso não indica, por si só, que a intervenção anterior falhou.</span>
                          </p>
                        )}
                        {antecedente && (
                          <p className="hist-vinculo">
                            <i className="bi bi-link-45deg" aria-hidden="true" /> Reincidência confirmada por {antecedente.vinculo.confirmedBy}: retorno de <strong>{antecedente.outra?.code}</strong>
                            <span className="d-block texto-apoio">Em {formatarDataHora(antecedente.vinculo.confirmedAt)}. Justificativa: {antecedente.vinculo.reason}</span>
                          </p>
                        )}
                        <div className="hist-cartao">
                          <div className="hist-topo">
                            <span className="codigo">{o.code}</span>
                            <span className="texto-apoio">aberta em {formatarData(o.createdAt)}</span>
                            <SeloSituacao status={o.status} />
                            <span className={`hist-classe ${h.classificacao}`}>{rotulo} · {detalhe}</span>
                          </div>
                          <p className="hist-relato"><strong>{o.summary}</strong> <span className="texto-apoio">· {o.category}</span></p>
                          <dl className="hist-dados">
                            <div>
                              <dt>Visitas</dt>
                              <dd>{h.visitas.length === 0 ? <span className="ausente">Nenhuma registrada</span>
                                : h.visitas.map((v) => `${v.tecnico || 'técnico não informado'} (${formatarData(v.startedAt)})`).join(' · ')}</dd>
                            </div>
                            <div>
                              <dt>Resultado documentado</dt>
                              <dd>{h.resultadoDocumentado
                                ? <>{h.resultadoDocumentado.rotulo && <strong>{h.resultadoDocumentado.rotulo}. </strong>}{h.resultadoDocumentado.texto}</>
                                : h.classificacao === 'ativa' ? <span className="texto-apoio">Ainda não há resultado final</span> : <span className="ausente">Não informado no registro</span>}</dd>
                            </div>
                            {h.pendencias.length > 0 && (
                              <div>
                                <dt>Pendências</dt>
                                <dd>{h.pendencias.map((p, i) => <span key={p.id || i} className="d-block">{p.estado}: {p.texto}</span>)}</dd>
                              </div>
                            )}
                          </dl>
                          {invalidados.map((x) => (
                            <p key={x.vinculo.id} className="texto-apoio mb-1 hist-invalidado">
                              <i className="bi bi-x-octagon" aria-hidden="true" /> Vínculo com {x.outra?.code} invalidado em {formatarData(x.vinculo.invalidatedAt)}: {x.vinculo.invalidationReason}
                            </p>
                          ))}
                          <div className="hist-acoes">
                            <button type="button" className="btn btn-contorno btn-sm" onClick={() => aoAbrirDetalhe(o.id)}>Detalhe</button>
                            <button type="button" className="btn btn-contorno btn-sm" onClick={() => aoAbrirReplay(o.id)}>
                              <i className="bi bi-play-circle me-1" aria-hidden="true" />Abrir REPLAY
                            </button>
                            <label className="form-check hist-comparar">
                              <input type="checkbox" className="form-check-input" checked={marcada} onChange={() => alternarComparacao(o.id)} />
                              <span className="form-check-label">Comparar</span>
                            </label>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
              {itens.length > 1 && (
                <div className="barra-comparar" aria-live="polite">
                  {paraComparar.length < 2
                    ? <span className="texto-apoio">{paraComparar.length === 0 ? 'Marque duas ocorrências para comparar.' : `${codigo(paraComparar[0])} marcada. Marque mais uma.`}</span>
                    : <>
                        <span>{codigo(paraComparar[0])} e {codigo(paraComparar[1])}</span>
                        <button type="button" className="btn btn-replay btn-sm" onClick={() => aoComparar(paraComparar[0], paraComparar[1])}>Comparar as duas</button>
                      </>}
                </div>
              )}
            </section>
          </article>
        )}
      </div>
    </div>
    </>
  );
}
