import { useEffect, useState } from 'react';
import { servicoReplay } from '../servicos/replayService.js';
import { formatarData, formatarRelativo } from '../regras/datas.js';
import { useTelaLarga } from '../hooks/useTelaLarga.js';
import { SeloPrioridade, SeloSituacao } from '../componentes/Selos.jsx';
import CasoTecnico from '../componentes/CasoTecnico.jsx';

// Entrada do REPLAY (#/meus-atendimentos[/<id>]): a fila pessoal do técnico da visão de demonstração e,
// ao abrir um chamado, o caso com os atendimentos anteriores do mesmo equipamento.
// A visão por técnico é uma escolha desta demonstração, não autenticação.
export default function PaginaMeusAtendimentos({
  dados, mapas, versao, tecnicoId, aoTrocarTecnico, ocorrenciaId, aba, aoMudarAba, aoSelecionar, aoVoltarLista,
  planoCenario, aoPrepararCenario, aoAbrirOperacao, aoAbrirReplay, ...acoesCaso
}) {
  const [fila, setFila] = useState(null);
  const larga = useTelaLarga();

  useEffect(() => {
    let ativo = true;
    setFila(null);
    if (!tecnicoId) return undefined;
    servicoReplay.listarAtendimentosDoTecnico(tecnicoId).then((f) => { if (ativo) setFila({ ...f, tecnicoId }); });
    return () => { ativo = false; };
  }, [tecnicoId, versao]);

  const tecnico = mapas.tecnicosPorId[tecnicoId];
  const carregada = fila && fila.tecnicoId === tecnicoId;
  const lista = carregada ? fila[aba] : [];
  // Seleção: a do endereço; em tela larga, sem seleção, o primeiro chamado ATIVO desta fila pessoal.
  const selecionadaId = ocorrenciaId || (larga && carregada && aba === 'ativos' ? fila.ativos[0]?.id : null) || null;
  const selecionada = selecionadaId ? dados.ocorrencias.find((o) => o.id === selecionadaId) || null : null;
  const doTecnico = Boolean(carregada && selecionada && (fila.ativos.some((o) => o.id === selecionada.id) || fila.concluidos.some((o) => o.id === selecionada.id)));
  const podePreparar = tecnicoId === 'tec-rafael' && planoCenario?.disponivel && planoCenario.acao !== 'nenhuma';

  return (
    <div className="visao-tecnico">
      <div className="faixa-visao">
        <p className="mb-0">
          <i className="bi bi-person-badge" aria-hidden="true" /> <strong>Visão de {tecnico?.name ?? '—'}</strong>
          <span className="texto-apoio"> · demonstração. Não é login.</span>
        </p>
        <div className="troca-tecnico">
          <label htmlFor="tecnico-visao">Ver como (demonstração)</label>
          <select id="tecnico-visao" className="form-select form-select-sm" value={tecnicoId || ''} onChange={(e) => aoTrocarTecnico(e.target.value)}>
            {dados.tecnicos.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.specialty}</option>)}
          </select>
        </div>
      </div>

      <div className={`tecnico-grade ${ocorrenciaId ? 'mostrando-caso' : ''}`}>
        <aside className="minha-fila" aria-labelledby="minha-fila-titulo">
          <h2 id="minha-fila-titulo" className="visually-hidden">Atendimentos de {tecnico?.name}</h2>
          <div className="segmentado-abas" role="group" aria-label="Quais atendimentos mostrar">
            {[['ativos', 'Ativos'], ['concluidos', 'Concluídos']].map(([id, rotulo]) => (
              <button key={id} type="button" aria-pressed={aba === id} className={aba === id ? 'ativo' : ''} onClick={() => aoMudarAba(id)}>
                {rotulo}{carregada && <span className="contagem-aba">{fila[id].length}</span>}
              </button>
            ))}
          </div>
          {!carregada ? <p className="texto-apoio p-2">Carregando…</p> : lista.length === 0 ? (
            <div className="estado-vazio p-3">
              <h3 className="h6">{aba === 'ativos' ? `Nenhum atendimento ativo atribuído a ${tecnico?.name}.` : `Nenhum atendimento concluído por ${tecnico?.name} nestes dados.`}</h3>
              {aba === 'ativos' && <p className="mb-2">Quando a Operação encaminhar uma ocorrência para {tecnico?.name}, ela aparece aqui.</p>}
              {aba === 'ativos' && podePreparar && (
                <button type="button" className="btn btn-contorno btn-sm" onClick={aoPrepararCenario}>Preparar cenário de Rafael…</button>
              )}
            </div>
          ) : (
            <ul className="fila" role="list" aria-label={aba === 'ativos' ? 'Atendimentos ativos' : 'Atendimentos concluídos'}>
              {lista.map((o) => {
                const eq = mapas.equipamentosPorId[o.equipmentId];
                const atual = o.id === selecionadaId;
                return (
                  <li key={o.id}>
                    <button type="button" className={`item-fila ${atual ? 'selecionado' : ''} ${aba === 'concluidos' ? 'historico' : ''}`}
                      aria-current={atual ? 'true' : undefined} onClick={() => aoSelecionar(o.id)}>
                      <span className="item-topo"><span className="codigo">{o.code}</span><SeloPrioridade priority={o.priority} /><SeloSituacao status={o.status} /></span>
                      <span className="item-resumo">{o.summary}</span>
                      <span className="item-local">{eq?.code} · {mapas.prediosPorId[eq?.buildingId]?.name}</span>
                      <span className="item-rodape">
                        <span>{aba === 'ativos' ? `Aberta ${formatarRelativo(o.createdAt)}` : `Resolvida em ${formatarData(o.resolvedAt)}`}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <section className="caso-area" aria-label="Caso selecionado">
          {selecionada && doTecnico ? (
            <CasoTecnico key={selecionada.id} ocorrencia={selecionada} mapas={mapas} versao={versao} aoVoltarLista={aoVoltarLista}
              aoAbrirReplay={aoAbrirReplay} {...acoesCaso} />
          ) : selecionada && carregada ? (
            <div className="estado-vazio">
              <button type="button" className="btn-voltar d-lg-none" onClick={aoVoltarLista}><i className="bi bi-arrow-left" aria-hidden="true" /> Voltar para meus atendimentos</button>
              <h2>{selecionada.code} não está atribuída a {tecnico?.name}</h2>
              <p>Responsável atual: {mapas.tecnicosPorId[selecionada.technicianId]?.name ?? 'nenhum'}. Ela não aparece como chamado de {tecnico?.name}.</p>
              <div className="d-flex flex-wrap gap-2">
                <button type="button" className="btn btn-contorno" onClick={() => aoAbrirReplay(selecionada.id)}>Consultar o REPLAY dela</button>
                <button type="button" className="btn btn-contorno" onClick={() => aoAbrirOperacao(selecionada.id)}>Abrir na Operação</button>
              </div>
            </div>
          ) : carregada && (
            <div className="estado-vazio">
              <h2>{fila.ativos.length ? 'Escolha um atendimento' : `${tecnico?.name} não tem atendimentos ativos`}</h2>
              <p>{fila.ativos.length
                ? 'Ao abrir um chamado, aparecem o problema atual e os atendimentos anteriores do mesmo equipamento.'
                : 'Os atendimentos concluídos continuam disponíveis na aba “Concluídos”, e o histórico de qualquer elevador em “Histórico de equipamentos”.'}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
