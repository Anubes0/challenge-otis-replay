import { useCallback, useEffect, useMemo, useState } from 'react';
import { servicoReplay } from './servicos/replayService.js';
import { useDadosReplay } from './hooks/useDadosReplay.js';
import { filtrarOcorrencias, filtrosVazios, ordenarFila } from './regras/ocorrencias.js';
import { destinoDeVolta, enderecoDe, lerEndereco, mesmaRota, pilhaAoNavegar, rotuloDeVolta } from './regras/navegacao.js';
import { TECNICO_PADRAO } from './regras/tecnico.js';
import { BarraLateral, Cabecalho } from './componentes/Estrutura.jsx';
import Dialogo from './componentes/Dialogo.jsx';
import FormRegistrarOcorrencia from './componentes/FormRegistrarOcorrencia.jsx';
import { ConfirmarCenario, ConfirmarRestauracao, FormEncaminhar } from './componentes/DialogosAcao.jsx';
import { ConfirmarResolucao } from './componentes/FormsAtendimento.jsx';
import LimiteDeErro from './componentes/LimiteDeErro.jsx';
import PaginaMeusAtendimentos from './paginas/PaginaMeusAtendimentos.jsx';
import PaginaOperacao from './paginas/PaginaOperacao.jsx';
import PaginaEquipamentos from './paginas/PaginaEquipamentos.jsx';
import PaginaGestao from './paginas/PaginaGestao.jsx';
import PaginaAtendimento from './paginas/PaginaAtendimento.jsx';
import PaginaReplay from './paginas/PaginaReplay.jsx';
import PaginaComparacao from './paginas/PaginaComparacao.jsx';

// Telas principais (menu). As demais são consultas abertas a partir delas e têm "Voltar" para a origem.
const BASES = ['meus-atendimentos', 'equipamentos', 'operacao', 'gestao'];
const TITULOS = {
  'meus-atendimentos': 'Meus atendimentos', equipamentos: 'Histórico de equipamentos', operacao: 'Operação', gestao: 'Gestão',
  atendimento: 'Atendimento', replay: 'REPLAY', comparar: 'Comparação',
};
const subtitulo = (pagina, nome) => ({
  'meus-atendimentos': `Os chamados de ${nome ?? 'quem atende'} e o que já aconteceu em cada equipamento`,
  equipamentos: 'Consulta da história de cada elevador',
  operacao: 'Visão de apoio: registro de ocorrências, fila geral e encaminhamento',
  gestao: 'Visão de apoio para liderança: o que está aberto, onde pesa e quanto tempo leva',
  atendimento: 'Registro da visita: observações, intervenções, esperas e pendências',
  replay: 'Reconstrução de uma ocorrência pelos registros',
  comparar: 'Duas ocorrências do mesmo equipamento, lado a lado',
}[pagina]);
const telaLarga = () => window.matchMedia('(min-width: 992px)').matches;

export default function App() {
  const { carregando, erro, dados, mapas, versao, recarregar } = useDadosReplay();
  const [rota, setRota] = useState(() => lerEndereco(window.location.hash));
  const [pilha, setPilha] = useState([]);                  // origens para o "Voltar"
  const { pagina } = rota;
  const [tecnicoId, setTecnicoId] = useState(null);        // técnico da visão de demonstração
  const [abaMeus, setAbaMeus] = useState('ativos');
  const [planoCenario, setPlanoCenario] = useState(null);
  const [filtros, setFiltros] = useState(filtrosVazios);
  const [selecionadaId, setSelecionadaId] = useState(null);   // seleção da Operação
  const [mostrandoDetalhe, setMostrandoDetalhe] = useState(false);
  const [dialogo, setDialogo] = useState(null);           // 'registrar' | 'encaminhar' | 'resolver' | 'restaurar' | 'cenario' | null
  const [resolverId, setResolverId] = useState(null);
  const [aviso, setAviso] = useState('');
  const [equipamentoId, setEquipamentoId] = useState('');

  useEffect(() => {
    if (carregando || erro) return;
    servicoReplay.obterVisaoDemonstracao().then((v) => setTecnicoId(v.tecnicoId));
  }, [carregando, erro]);

  useEffect(() => {
    if (carregando || erro) return undefined;
    let ativo = true;
    servicoReplay.avaliarCenarioDemonstracao().then((p) => { if (ativo) setPlanoCenario(p); });
    return () => { ativo = false; };
  }, [carregando, erro, versao]);

  // Endereço: voltar/avançar do navegador e recarregar funcionam. Se o navegador voltou para a origem
  // guardada, ela sai da pilha.
  useEffect(() => {
    const aoMudarHash = () => {
      const nova = lerEndereco(window.location.hash);
      setRota((atual) => (mesmaRota(atual, nova) ? atual : nova));
      setPilha((p) => (p.length && mesmaRota(p.at(-1), nova) ? p.slice(0, -1) : p));
    };
    window.addEventListener('hashchange', aoMudarHash);
    return () => window.removeEventListener('hashchange', aoMudarHash);
  }, []);

  const mudarEndereco = (destino) => {
    const endereco = enderecoDe(destino);
    if (window.location.hash !== endereco) window.location.hash = endereco;
    setRota(destino.pagina === 'operacao' ? { ...destino, ocorrenciaId: null } : destino);
    window.scrollTo({ top: 0 });
  };

  // A Operação guarda a seleção fora do endereço; ao empilhar, ela vai junto para o "Voltar".
  const irPara = (destino, { empilhar = false, porMenu = false } = {}) => {
    const nova = { ocorrenciaId: null, outraId: null, ...destino };
    const origem = pagina === 'operacao' ? { ...rota, ocorrenciaId: selecionadaId } : rota;
    setPilha((p) => (porMenu ? [] : pilhaAoNavegar(p, origem, nova, { empilhar })));
    mudarEndereco(nova);
  };
  const navegarMenu = (destinoPagina) => irPara({ pagina: destinoPagina }, { porMenu: true });

  const ocorrenciaPorId = useCallback((id) => dados.ocorrencias.find((o) => o.id === id) || null, [dados.ocorrencias]);
  const ehDoTecnico = (id) => Boolean(id && tecnicoId && ocorrenciaPorId(id)?.technicianId === tecnicoId);

  const alvoDeVolta = destinoDeVolta(pilha, rota, { ehDoTecnico: ehDoTecnico(rota.ocorrenciaId) });
  const rotuloVoltar = rotuloDeVolta(alvoDeVolta.destino, ocorrenciaPorId(alvoDeVolta.destino.ocorrenciaId)?.code);
  const voltar = () => {
    const { destino, pilha: resto } = alvoDeVolta;
    setPilha(resto);
    if (destino.pagina === 'operacao' && destino.ocorrenciaId) { setSelecionadaId(destino.ocorrenciaId); setMostrandoDetalhe(true); }
    mudarEndereco(destino);
  };

  // Em tela larga, a Operação abre a primeira ocorrência da fila geral (só na Operação).
  useEffect(() => {
    if (pagina !== 'operacao' || selecionadaId || carregando || !telaLarga()) return;
    const primeira = ordenarFila(filtrarOcorrencias(dados.ocorrencias, filtros, mapas))[0];
    if (primeira) setSelecionadaId(primeira.id);
  }, [pagina, carregando, dados.ocorrencias, filtros, mapas, selecionadaId]);

  const selecionar = (id) => {
    setSelecionadaId(id);
    setMostrandoDetalhe(true);
    if (pagina !== 'operacao') irPara({ pagina: 'operacao' });
    else if (!telaLarga()) window.scrollTo({ top: 0 });     // no celular, o detalhe é uma nova etapa
  };

  // "Abrir" uma ocorrência: se é do técnico da visão, abre no caso dele; senão, na Operação.
  const abrirOcorrencia = (id) => {
    const o = ocorrenciaPorId(id);
    if (o && ehDoTecnico(id)) {
      setAbaMeus(o.status === 'Resolvida' ? 'concluidos' : 'ativos');
      irPara({ pagina: 'meus-atendimentos', ocorrenciaId: id });
    } else selecionar(id);
  };

  const mudarFiltros = (parcial) => setFiltros((f) => ({ ...f, ...parcial }));
  const limparFiltros = () => setFiltros(filtrosVazios());
  const fecharDialogo = useCallback(() => setDialogo(null), []);

  async function registrar(entrada) {
    const criada = await servicoReplay.criarOcorrencia(entrada);
    await recarregar();
    // Se a nova ocorrência não aparecer com os filtros atuais, eles são limpos (e isso é avisado).
    const visivel = filtrarOcorrencias([criada], filtros, mapas).length > 0;
    if (!visivel) limparFiltros();
    setDialogo(null);
    selecionar(criada.id);
    setAviso(`Ocorrência ${criada.code} registrada${visivel ? '' : '. Os filtros foram limpos para mostrá-la'}.`);
  }

  async function encaminhar(technicianId) {
    const atualizada = await servicoReplay.encaminharOcorrencia(selecionadaId, technicianId);
    await recarregar();
    setDialogo(null);
    setAviso(`${atualizada.code} encaminhada para ${mapas.tecnicosPorId[technicianId]?.name}.`);
  }

  async function restaurar() {
    await servicoReplay.restaurarExemplos();
    await recarregar();
    setDialogo(null);
    setFiltros(filtrosVazios());
    setSelecionadaId(null);
    setMostrandoDetalhe(false);
    setAbaMeus('ativos');
    navegarMenu('meus-atendimentos');
    setAviso('Exemplos fictícios restaurados.');
  }

  async function trocarTecnico(id) {
    await servicoReplay.definirTecnicoDemonstracao(id);
    setTecnicoId(id);
    setAbaMeus('ativos');
    navegarMenu('meus-atendimentos');                         // a seleção anterior não continua aberta
  }

  async function prepararCenario() {
    const feito = await servicoReplay.prepararCenarioDemonstracao();
    await recarregar();
    setDialogo(null);
    if (tecnicoId !== TECNICO_PADRAO) { await servicoReplay.definirTecnicoDemonstracao(TECNICO_PADRAO); setTecnicoId(TECNICO_PADRAO); }
    setAbaMeus('ativos');
    irPara({ pagina: 'meus-atendimentos', ocorrenciaId: feito.ocorrencia.id }, { porMenu: true });
    setAviso(`${feito.ocorrencia.code} ${feito.acao === 'criar' ? 'criada como caso fictício e encaminhada' : 'encaminhada'} a Rafael.`);
  }

  const abrirAtendimento = (id) => irPara({ pagina: 'atendimento', ocorrenciaId: id });
  const abrirReplay = (id) => irPara({ pagina: 'replay', ocorrenciaId: id });
  const abrirComparacao = (idA, idB) => irPara({ pagina: 'comparar', ocorrenciaId: idA, outraId: idB });
  const verHistoricoEquipamento = (eqId) => { setEquipamentoId(eqId); irPara({ pagina: 'equipamentos' }, { empilhar: true }); };

  // Iniciar visita: o serviço impede duas visitas abertas; a tela segue para o registro do atendimento.
  async function iniciarVisita(occurrenceId) {
    await servicoReplay.iniciarVisita(occurrenceId);
    await recarregar();
    abrirAtendimento(occurrenceId);
    setAviso('Visita iniciada.');
  }

  const pedirResolucao = (occurrenceId) => { setResolverId(occurrenceId); setDialogo('resolver'); };

  async function resolver() {
    const resolvida = await servicoReplay.resolverOcorrencia(resolverId);
    await recarregar();
    setDialogo(null);
    setAviso(`${resolvida.code} resolvida. O histórico do atendimento continua disponível para consulta.`);
  }

  const abrirNaOperacao = (equipmentId, occurrenceId) => {
    setFiltros({ ...filtrosVazios(), equipmentId });
    selecionar(occurrenceId);
  };

  const selecionada = useMemo(() => dados.ocorrencias.find((o) => o.id === selecionadaId), [dados.ocorrencias, selecionadaId]);
  const aResolver = dados.ocorrencias.find((o) => o.id === resolverId);
  const nomeTecnico = mapas.tecnicosPorId[tecnicoId]?.name;
  const areaAtiva = BASES.includes(pagina) ? pagina : (pilha.find((r) => BASES.includes(r.pagina))?.pagina ?? 'meus-atendimentos');
  const cenarioDisponivel = planoCenario?.disponivel && planoCenario.acao !== 'nenhuma';

  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(''), 6000);
    return () => clearTimeout(t);
  }, [aviso]);

  const acoesComuns = {
    mapas, versao, aoAbrirReplay: abrirReplay, aoComparar: abrirComparacao, aoAlterar: recarregar, aoAvisar: setAviso,
  };

  return (
    <div className="app">
      <a href="#conteudo" className="pular-link">Pular para o conteúdo</a>
      <BarraLateral pagina={areaAtiva} aoNavegar={navegarMenu} aoRestaurar={() => setDialogo('restaurar')}
        aoPrepararCenario={cenarioDisponivel ? () => setDialogo('cenario') : null} />
      <main id="conteudo" className="principal" tabIndex={-1}>
        <Cabecalho titulo={TITULOS[pagina]} subtitulo={subtitulo(pagina, nomeTecnico)}
          aoRegistrar={pagina === 'operacao' ? () => setDialogo('registrar') : null} />
        <div className="aviso-status" role="status" aria-live="polite">
          {aviso && <span><i className="bi bi-check2-circle" aria-hidden="true" /> {aviso}</span>}
        </div>

        {carregando && <p className="estado-carregando"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />Carregando dados da demonstração…</p>}
        {erro && (
          <div className="estado-erro" role="alert">
            <h2>Não foi possível ler os dados desta demonstração</h2>
            <p>{erro.message} Nada foi apagado automaticamente.</p>
            <p className="texto-apoio">Se quiser recomeçar com os exemplos fictícios, use “Restaurar exemplos”. Uma cópia do conteúdo atual é guardada antes.</p>
            <button type="button" className="btn btn-contorno" onClick={() => setDialogo('restaurar')}>Restaurar exemplos…</button>
          </div>
        )}

        <LimiteDeErro chave={enderecoDe(rota)}>
        {!carregando && !erro && pagina === 'meus-atendimentos' && tecnicoId && (
          <PaginaMeusAtendimentos dados={dados} tecnicoId={tecnicoId} aoTrocarTecnico={trocarTecnico}
            ocorrenciaId={rota.ocorrenciaId} aba={abaMeus} aoMudarAba={(a) => { setAbaMeus(a); if (rota.ocorrenciaId) navegarMenu('meus-atendimentos'); }}
            aoSelecionar={(id) => irPara({ pagina: 'meus-atendimentos', ocorrenciaId: id }, { porMenu: true })}
            aoVoltarLista={() => navegarMenu('meus-atendimentos')}
            planoCenario={planoCenario} aoPrepararCenario={() => setDialogo('cenario')} aoAbrirOperacao={selecionar}
            aoIniciarVisita={iniciarVisita} aoAbrirAtendimento={abrirAtendimento} aoResolver={pedirResolucao}
            aoVerHistorico={verHistoricoEquipamento} aoAbrirOcorrencia={abrirOcorrencia} {...acoesComuns} />
        )}
        {!carregando && !erro && pagina === 'operacao' && (
          <PaginaOperacao dados={dados} filtros={filtros} aoMudarFiltros={mudarFiltros}
            aoLimparFiltros={limparFiltros} selecionadaId={selecionadaId} aoSelecionar={selecionar}
            mostrandoDetalhe={mostrandoDetalhe} aoVoltar={() => setMostrandoDetalhe(false)}
            aoEncaminhar={() => setDialogo('encaminhar')} aoRegistrar={() => setDialogo('registrar')}
            aoIniciarVisita={iniciarVisita} aoAbrirAtendimento={abrirAtendimento} aoResolver={pedirResolucao} {...acoesComuns} />
        )}
        {!carregando && !erro && pagina === 'gestao' && (
          <PaginaGestao versao={versao} mapas={mapas} aoAbrirOcorrencia={abrirOcorrencia}
            aoVerHistorico={verHistoricoEquipamento} aoAbrirOperacao={() => navegarMenu('operacao')} />
        )}
        {!carregando && !erro && pagina === 'atendimento' && (
          <PaginaAtendimento key={rota.ocorrenciaId} ocorrenciaId={rota.ocorrenciaId} dados={dados}
            aoVoltar={voltar} rotuloVoltar={rotuloVoltar} aoIniciarVisita={iniciarVisita}
            aoResolver={pedirResolucao} aoAbrirOcorrencia={abrirOcorrencia} aoVerHistorico={verHistoricoEquipamento} {...acoesComuns} />
        )}
        {!carregando && !erro && pagina === 'equipamentos' && (
          <PaginaEquipamentos dados={dados} mapas={mapas} versao={versao} equipamentoId={equipamentoId} aoSelecionarEquipamento={setEquipamentoId}
            aoAbrirNaOperacao={abrirNaOperacao} aoAbrirDetalhe={abrirOcorrencia} aoAbrirReplay={abrirReplay} aoComparar={abrirComparacao}
            rotuloVoltar={pilha.length ? rotuloVoltar : null} aoVoltar={voltar} />
        )}
        {!carregando && !erro && pagina === 'replay' && (
          <PaginaReplay key={rota.ocorrenciaId} ocorrenciaId={rota.ocorrenciaId} versao={versao} rotuloVoltar={rotuloVoltar}
            aoVoltar={voltar} aoAbrirDetalhe={abrirOcorrencia} aoAbrirReplay={abrirReplay} />
        )}
        {!carregando && !erro && pagina === 'comparar' && (
          <PaginaComparacao key={`${rota.ocorrenciaId}-${rota.outraId}`} idA={rota.ocorrenciaId} idB={rota.outraId} versao={versao}
            rotuloVoltar={rotuloVoltar} aoVoltar={voltar} aoAbrirReplay={abrirReplay} aoAbrirDetalhe={abrirOcorrencia} />
        )}
        </LimiteDeErro>
      </main>

      <Dialogo aberto={dialogo === 'registrar'} aoFechar={fecharDialogo} titulo="Registrar ocorrência" largura="lg"
        descricao="Registre o que foi relatado. A prioridade é definida por quem registra; o encaminhamento não depende de consultar o histórico.">
        <FormRegistrarOcorrencia predios={dados.predios} equipamentos={dados.equipamentos} aoSalvar={registrar} aoCancelar={fecharDialogo} />
      </Dialogo>
      <Dialogo aberto={dialogo === 'encaminhar' && Boolean(selecionada)} aoFechar={fecharDialogo}
        titulo={selecionada?.technicianId ? 'Trocar responsável' : 'Encaminhar técnico'}
        descricao={selecionada ? `${selecionada.code} · ${selecionada.summary}` : ''}>
        {selecionada && <FormEncaminhar ocorrencia={selecionada} tecnicos={dados.tecnicos} ocorrencias={dados.ocorrencias}
          aoConfirmar={encaminhar} aoCancelar={fecharDialogo} />}
      </Dialogo>
      <Dialogo aberto={dialogo === 'resolver' && Boolean(aResolver)} aoFechar={fecharDialogo} titulo="Resolver ocorrência?"
        descricao={aResolver ? `${aResolver.code} · ${aResolver.summary}` : ''}>
        {aResolver && <ConfirmarResolucao ocorrencia={aResolver} tecnicosPorId={mapas.tecnicosPorId} aoConfirmar={resolver} aoCancelar={fecharDialogo} />}
      </Dialogo>
      <Dialogo aberto={dialogo === 'cenario'} aoFechar={fecharDialogo} titulo="Preparar cenário de Rafael?"
        descricao="Ação de demonstração: deixa um caso ativo do AUR-02 com Rafael, para mostrar a consulta aos atendimentos anteriores.">
        <ConfirmarCenario aoConfirmar={prepararCenario} aoCancelar={fecharDialogo} />
      </Dialogo>
      <Dialogo aberto={dialogo === 'restaurar'} aoFechar={fecharDialogo} titulo="Restaurar exemplos fictícios?">
        <ConfirmarRestauracao aoConfirmar={restaurar} aoCancelar={fecharDialogo} />
      </Dialogo>
    </div>
  );
}
