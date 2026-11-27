import { useMemo } from 'react';
import { calcularContadores, filtrarOcorrencias, ordenarFila, temFiltros } from '../regras/ocorrencias.js';
import { BarraFiltros, FilaOcorrencias } from '../componentes/FilaOcorrencias.jsx';
import DetalheOcorrencia from '../componentes/DetalheOcorrencia.jsx';

// Central de operação: fila filtrável à esquerda e a ocorrência selecionada à direita.
// Em telas estreitas, fila e detalhe viram duas etapas, com "Voltar para a fila".
export default function PaginaOperacao({
  dados, mapas, versao, filtros, aoMudarFiltros, aoLimparFiltros,
  selecionadaId, aoSelecionar, mostrandoDetalhe, aoVoltar, aoEncaminhar, aoRegistrar, aoIniciarVisita, aoAbrirAtendimento, aoResolver,
  aoAbrirReplay, aoComparar, aoAlterar, aoAvisar,
}) {
  const fila = useMemo(
    () => ordenarFila(filtrarOcorrencias(dados.ocorrencias, filtros, mapas)), [dados.ocorrencias, filtros, mapas]);
  const contadores = useMemo(() => calcularContadores(dados.ocorrencias), [dados.ocorrencias]);
  // A seleção vale mesmo que a ocorrência saia do filtro: a pessoa não perde o que estava lendo.
  const selecionada = dados.ocorrencias.find((o) => o.id === selecionadaId) || null;

  return (
    <>
      {/* no celular, os filtros servem à fila: somem enquanto o detalhe está aberto */}
      <div className={mostrandoDetalhe ? 'some-no-celular' : ''}>
        <BarraFiltros filtros={filtros} aoMudar={aoMudarFiltros} aoLimpar={aoLimparFiltros} temFiltro={temFiltros(filtros)}
          equipamentoFiltrado={mapas.equipamentosPorId[filtros.equipmentId]} contadores={contadores} />
      </div>
      <div className={`row g-0 area-trabalho ${mostrandoDetalhe ? 'mostrando-detalhe' : ''}`}>
        <div className="col-12 col-lg-5 col-xl-4 coluna-fila">
          <p className="visually-hidden" aria-live="polite">{fila.length} ocorrências na fila</p>
          <FilaOcorrencias ocorrencias={fila} totalCadastradas={dados.ocorrencias.length} selecionadaId={selecionadaId}
            aoSelecionar={aoSelecionar} mapas={mapas} temFiltro={temFiltros(filtros)} aoLimpar={aoLimparFiltros} aoRegistrar={aoRegistrar} />
        </div>
        <div className="col-12 col-lg-7 col-xl-8 coluna-detalhe">
          {selecionada ? (
            <DetalheOcorrencia key={selecionada.id} ocorrencia={selecionada} mapas={mapas} versao={versao}
              aoEncaminhar={aoEncaminhar} aoVoltar={aoVoltar} aoAbrirOcorrencia={aoSelecionar}
              aoIniciarVisita={aoIniciarVisita} aoAbrirAtendimento={aoAbrirAtendimento} aoResolver={aoResolver}
              aoAbrirReplay={aoAbrirReplay} aoComparar={aoComparar} aoAlterar={aoAlterar} aoAvisar={aoAvisar} />
          ) : (
            <div className="estado-vazio">
              <h2>Nenhuma ocorrência selecionada</h2>
              <p>Escolha uma ocorrência na fila para ver o relato, o responsável e o contexto do equipamento.</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
