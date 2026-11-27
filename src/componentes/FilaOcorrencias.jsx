import { SITUACOES, PRIORIDADES } from '../regras/ocorrencias.js';
import { formatarRelativo } from '../regras/datas.js';
import { SeloPrioridade, SeloSituacao } from './Selos.jsx';

export function BarraFiltros({ filtros, aoMudar, aoLimpar, temFiltro, equipamentoFiltrado, contadores }) {
  return (
    <section className="barra-filtros" aria-label="Busca e filtros">
      <div className="row g-2 align-items-end">
        <div className="col-12 col-md">
          <label htmlFor="busca" className="form-label rotulo-pequeno">Buscar</label>
          <div className="campo-busca">
            <i className="bi bi-search" aria-hidden="true" />
            <input id="busca" type="search" className="form-control" placeholder="Código, prédio, equipamento ou resumo"
              value={filtros.texto} onChange={(e) => aoMudar({ texto: e.target.value })} />
          </div>
        </div>
        <div className="col-6 col-md-auto">
          <label htmlFor="filtro-situacao" className="form-label rotulo-pequeno">Situação</label>
          <select id="filtro-situacao" className="form-select" value={filtros.situacao} onChange={(e) => aoMudar({ situacao: e.target.value })}>
            <option value="">Todas</option>
            <option value="ativas">Em aberto (ativas)</option>
            {SITUACOES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="col-6 col-md-auto">
          <label htmlFor="filtro-prioridade" className="form-label rotulo-pequeno">Prioridade</label>
          <select id="filtro-prioridade" className="form-select" value={filtros.prioridade} onChange={(e) => aoMudar({ prioridade: e.target.value })}>
            <option value="">Todas</option>
            {PRIORIDADES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div className="col-12 col-md-auto">
          <button type="button" className="btn btn-contorno w-100" onClick={aoLimpar} disabled={!temFiltro}>Limpar filtros</button>
        </div>
      </div>
      <div className="linha-resumo">
        {equipamentoFiltrado && (
          <span className="filtro-ativo">
            Equipamento {equipamentoFiltrado.code}
            <button type="button" onClick={() => aoMudar({ equipmentId: '' })} aria-label={`Remover filtro do equipamento ${equipamentoFiltrado.code}`}>
              <i className="bi bi-x" aria-hidden="true" />
            </button>
          </span>
        )}
        <p className="contadores" aria-live="polite">
          <span><strong>{contadores.emAberto}</strong> em aberto</span>
          <span><strong>{contadores.semResponsavel}</strong> sem responsável</span>
          <span><strong>{contadores.encaminhadas}</strong> encaminhadas</span>
          <span><strong>{contadores.emAtendimento}</strong> em atendimento</span>
          <span><strong>{contadores.pendentes}</strong> pendentes</span>
          <span><strong>{contadores.aguardandoEncerramento}</strong> aguardando encerramento</span>
        </p>
      </div>
    </section>
  );
}

export function FilaOcorrencias({ ocorrencias, totalCadastradas, selecionadaId, aoSelecionar, mapas, temFiltro, aoLimpar, aoRegistrar }) {
  if (totalCadastradas === 0) {
    return (
      <div className="estado-vazio">
        <h2>Nenhuma ocorrência cadastrada</h2>
        <p>Registre a primeira ocorrência para começar a acompanhar o atendimento.</p>
        <button type="button" className="btn btn-replay" onClick={aoRegistrar}>Registrar ocorrência</button>
      </div>
    );
  }
  if (ocorrencias.length === 0) {
    return (
      <div className="estado-vazio">
        <h2>Nenhuma ocorrência corresponde aos filtros</h2>
        <p>Revise a busca ou os filtros. As {totalCadastradas} ocorrências cadastradas continuam salvas.</p>
        {temFiltro && <button type="button" className="btn btn-contorno" onClick={aoLimpar}>Limpar filtros</button>}
      </div>
    );
  }
  const agora = new Date();
  return (
    <ul className="fila" role="list" aria-label="Fila de ocorrências">
      {ocorrencias.map((o) => {
        const eq = mapas.equipamentosPorId[o.equipmentId];
        const predio = eq && mapas.prediosPorId[eq.buildingId];
        const tecnico = mapas.tecnicosPorId[o.technicianId];
        const selecionada = o.id === selecionadaId;
        return (
          <li key={o.id}>
            <button type="button" className={`item-fila ${selecionada ? 'selecionado' : ''} ${o.status === 'Resolvida' ? 'historico' : ''}`}
              aria-current={selecionada ? 'true' : undefined} onClick={() => aoSelecionar(o.id)}>
              <span className="item-topo">
                <span className="codigo">{o.code}</span>
                <SeloPrioridade priority={o.priority} />
                <SeloSituacao status={o.status} />
              </span>
              <span className="item-resumo">{o.summary}</span>
              <span className="item-local">{eq?.code} · {predio?.name}</span>
              <span className="item-rodape">
                <span>{o.status === 'Resolvida' ? `Aberta ${formatarRelativo(o.createdAt, agora)}` : formatarRelativo(o.createdAt, agora)}</span>
                <span className={tecnico ? '' : 'sem-responsavel'}>{tecnico ? tecnico.name : 'Sem responsável'}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
