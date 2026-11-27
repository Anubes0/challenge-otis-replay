// Moldura do aplicativo. A entrada é a visão do técnico; a Operação aparece separada, como apoio.
const AREAS = [
  { id: 'meus-atendimentos', rotulo: 'Meus atendimentos', curto: 'Atendimentos', icone: 'bi-person-badge' },
  { id: 'equipamentos', rotulo: 'Histórico de equipamentos', curto: 'Equipamentos', icone: 'bi-building' },
];
const APOIO = [
  { id: 'operacao', rotulo: 'Operação', curto: 'Operação', icone: 'bi-broadcast-pin' },
  { id: 'gestao', rotulo: 'Gestão', curto: 'Gestão', icone: 'bi-bar-chart-line' },
];

function LinkArea({ area, ativa, aoNavegar }) {
  return (
    <li>
      <a href={`#/${area.id}`} className={`nav-area ${ativa ? 'ativa' : ''}`} aria-current={ativa ? 'page' : undefined}
        onClick={(e) => { e.preventDefault(); aoNavegar(area.id); }}>
        <i className={`bi ${area.icone}`} aria-hidden="true" />
        <span className="nav-texto">
          <span className="nav-rotulo-longo">{area.rotulo}</span>
          <span className="nav-rotulo-curto" aria-hidden="true">{area.curto}</span>
          {area.nota && <span className="nav-nota">{area.nota}</span>}
        </span>
      </a>
    </li>
  );
}

export function BarraLateral({ pagina, aoNavegar, aoRestaurar, aoPrepararCenario }) {
  return (
    <nav className="barra-lateral" aria-label="Áreas do REPLAY">
      <a className="marca" href="#/meus-atendimentos" onClick={(e) => { e.preventDefault(); aoNavegar('meus-atendimentos'); }}>
        <span className="marca-simbolo" aria-hidden="true">R</span>
        <span className="marca-nome">REPLAY</span>
      </a>
      <ul className="nav-areas" role="list">
        {AREAS.map((a) => <LinkArea key={a.id} area={a} ativa={pagina === a.id} aoNavegar={aoNavegar} />)}
      </ul>
      <p className="nav-grupo" id="nav-apoio">Apoio</p>
      <ul className="nav-areas nav-apoio" role="list" aria-labelledby="nav-apoio">
        {APOIO.map((a) => <LinkArea key={a.id} area={a} ativa={pagina === a.id} aoNavegar={aoNavegar} />)}
      </ul>
      <div className="barra-rodape">
        <p className="mb-2">
          <strong>Demonstração local.</strong> Dados fictícios, salvos só neste navegador.
        </p>
        {aoPrepararCenario && (
          <button type="button" className="btn-texto d-block mb-1" onClick={aoPrepararCenario}>
            <i className="bi bi-person-gear" aria-hidden="true" /> Preparar cenário de Rafael
          </button>
        )}
        <button type="button" className="btn-texto" onClick={aoRestaurar}>
          <i className="bi bi-arrow-counterclockwise" aria-hidden="true" /> Restaurar exemplos
        </button>
      </div>
    </nav>
  );
}

// O botão "Registrar ocorrência" só aparece onde ele é a ação principal (Operação).
export function Cabecalho({ titulo, subtitulo, aoRegistrar }) {
  return (
    <header className="cabecalho">
      <div className="cabecalho-texto">
        <h1>{titulo}</h1>
        {subtitulo && <p>{subtitulo}</p>}
      </div>
      <span className="selo-demo" title="Dados fictícios salvos apenas neste navegador">
        <i className="bi bi-laptop" aria-hidden="true" /> Demonstração · dados fictícios
      </span>
      {aoRegistrar && (
        <button type="button" className="btn btn-replay" onClick={aoRegistrar}>
          <i className="bi bi-plus-lg me-1" aria-hidden="true" /> Registrar ocorrência
        </button>
      )}
    </header>
  );
}
