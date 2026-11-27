import { useEffect, useState } from 'react';
import { servicoReplay } from '../servicos/replayService.js';
import { formatarData, formatarDataHora, formatarRelativo } from '../regras/datas.js';
import { formatarIntervalo } from '../regras/replay.js';
import { SeloPrioridade, SeloSituacao } from '../componentes/Selos.jsx';

// Painel de gestão (bloco 04): visão agregada para liderança. Só lê: nada aqui grava dados.
// Cada número vem dos registros; tempos dizem quantos registros entram na conta, e o que não dá
// para calcular aparece como "Não calculável" (nunca como zero). Não há ranking de técnicos.
const LIMITE_ATENCAO = 6;

const Tempo = ({ info }) => (info.mediaMin === null ? <span className="gestao-nao-calculavel">Não calculável</span> : formatarIntervalo(info.mediaMin));

function Indicador({ valor, rotulo, destaque = false, nota }) {
  return (
    <li className={`gestao-indicador ${destaque && valor > 0 ? 'gestao-indicador-alerta' : ''}`}>
      <span className="gestao-indicador-valor">{valor}</span>
      <span className="gestao-indicador-rotulo">{rotulo}</span>
      {nota && <span className="gestao-indicador-nota">{nota}</span>}
    </li>
  );
}

// Barras horizontais em CSS puro: o número sempre aparece escrito ao lado (a barra só reforça).
function Barras({ itens, rotuloLista }) {
  const maximo = Math.max(1, ...itens.map((i) => i.total));
  return (
    <ul className="gestao-barras" role="list" aria-label={rotuloLista}>
      {itens.map((i) => (
        <li key={i.rotulo}>
          <span className="gestao-barra-rotulo">{i.rotulo}</span>
          <span className="gestao-barra-trilho" aria-hidden="true"><span style={{ width: `${(i.total / maximo) * 100}%` }} /></span>
          <span className="gestao-barra-valor">{i.total}</span>
        </li>
      ))}
    </ul>
  );
}

export default function PaginaGestao({ versao, mapas, aoAbrirOcorrencia, aoVerHistorico, aoAbrirOperacao }) {
  const [ind, setInd] = useState(null);
  const [erro, setErro] = useState(null);

  useEffect(() => {
    let ativo = true;
    servicoReplay.obterIndicadoresGestao().then((r) => { if (ativo) setInd(r); }).catch((e) => { if (ativo) setErro(e); });
    return () => { ativo = false; };
  }, [versao]);

  if (erro) return <div className="estado-erro" role="alert"><h2>Não foi possível calcular os indicadores</h2><p>{erro.message}</p></div>;
  if (!ind) return <p className="estado-carregando"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />Calculando indicadores…</p>;

  const { totais, tempos, atencao, distribuicoes, porTecnico, porEquipamento } = ind;
  const agora = new Date(ind.geradoEm);
  const visiveis = atencao.slice(0, LIMITE_ATENCAO);
  const nome = (id) => mapas.tecnicosPorId[id]?.name;
  const temResultados = distribuicoes.resultados.some((r) => r.total > 0 && r.rotulo !== 'Resultado não informado');
  const equipamentosComOcorrencia = porEquipamento.filter((e) => e.total > 0);
  const semOcorrencia = porEquipamento.length - equipamentosComOcorrencia.length;

  return (
    <div className="gestao">
      <p className="texto-apoio gestao-intro">
        Atualizado em {formatarDataHora(ind.geradoEm)}. Os números descrevem o que foi registrado; não avaliam pessoas nem indicam causa.
      </p>

      <section aria-labelledby="gestao-resumo">
        <h2 id="gestao-resumo" className="visually-hidden">Resumo</h2>
        <ul className="gestao-indicadores" role="list">
          <Indicador valor={totais.emAberto} rotulo="Em aberto" nota={`de ${totais.ocorrencias} ocorrências`} />
          <Indicador valor={totais.emergenciasAtivas} rotulo="Emergências ativas" destaque
            nota={totais.pessoasRetidasAtivas ? `${totais.pessoasRetidasAtivas} com pessoas retidas relatadas` : undefined} />
          <Indicador valor={totais.semResponsavel} rotulo="Sem responsável" destaque nota="ocorrências ativas" />
          <Indicador valor={totais.pendenciasAbertas} rotulo="Pendências abertas" nota="registradas nas visitas" />
          <Indicador valor={totais.resolvidas} rotulo="Resolvidas" />
          <Indicador valor={totais.reincidenciasConfirmadas} rotulo="Reincidências confirmadas" nota="vínculos ativos" />
        </ul>
      </section>

      <section className="cartao gestao-atencao" aria-labelledby="gestao-atencao">
        <div className="gestao-titulo-linha">
          <h3 id="gestao-atencao">Exigem atenção agora</h3>
          <button type="button" className="btn-link-inline" onClick={aoAbrirOperacao}>Ver a fila completa na Operação</button>
        </div>
        <p className="texto-apoio mb-2">Ordem da fila: prioridade e, depois, a mais antiga. Os destaques são fatos do registro.</p>
        {visiveis.length === 0 ? (
          <p className="texto-secundario mb-0">Nenhuma ocorrência ativa no momento.</p>
        ) : (
          <ul className="gestao-lista-atencao" role="list">
            {visiveis.map(({ ocorrencia: o, motivos }) => {
              const eq = mapas.equipamentosPorId[o.equipmentId];
              const predio = eq && mapas.prediosPorId[eq.buildingId];
              return (
                <li key={o.id}>
                  <button type="button" className="item-fila gestao-item" onClick={() => aoAbrirOcorrencia(o.id)}>
                    <span className="item-topo">
                      <span className="codigo">{o.code}</span>
                      <SeloPrioridade priority={o.priority} />
                      <SeloSituacao status={o.status} />
                    </span>
                    <span className="item-resumo">{o.summary}</span>
                    <span className="item-local">{eq?.code} · {predio?.name}</span>
                    {motivos.length > 0 && (
                      <span className="gestao-motivos">
                        {motivos.map((m) => <span key={m} className="gestao-motivo">{m}</span>)}
                      </span>
                    )}
                    <span className="item-rodape">
                      <span>Aberta {formatarRelativo(o.createdAt, agora)}</span>
                      <span className={o.technicianId ? '' : 'sem-responsavel'}>{o.technicianId ? nome(o.technicianId) : 'Sem responsável'}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {atencao.length > LIMITE_ATENCAO && (
          <p className="texto-apoio mt-2 mb-0">Mostrando {LIMITE_ATENCAO} de {atencao.length} ocorrências ativas.</p>
        )}
      </section>

      <div className="gestao-grade">
        <section className="cartao" aria-labelledby="gestao-situacao">
          <h3 id="gestao-situacao">Situação das ocorrências</h3>
          <Barras itens={distribuicoes.situacao} rotuloLista="Ocorrências por situação" />
        </section>
        <section className="cartao" aria-labelledby="gestao-prioridade">
          <h3 id="gestao-prioridade">Prioridade das ocorrências ativas</h3>
          <Barras itens={distribuicoes.prioridadeAtivas} rotuloLista="Ocorrências ativas por prioridade" />
          <p className="texto-apoio mt-2 mb-0">A prioridade é informada por quem registra a ocorrência.</p>
        </section>
        <section className="cartao" aria-labelledby="gestao-categoria">
          <h3 id="gestao-categoria">Categoria do relato</h3>
          <Barras itens={distribuicoes.categoria} rotuloLista="Ocorrências por categoria" />
        </section>
        {temResultados && (
          <section className="cartao" aria-labelledby="gestao-resultado">
            <h3 id="gestao-resultado">Resultado das visitas concluídas</h3>
            <Barras itens={distribuicoes.resultados} rotuloLista="Visitas concluídas por resultado" />
            <p className="texto-apoio mt-2 mb-0">Visitas antigas sem resultado estruturado ficam em “Resultado não informado”.</p>
          </section>
        )}
      </div>

      <section className="cartao" aria-labelledby="gestao-tempos">
        <h3 id="gestao-tempos">Tempos</h3>
        <dl className="gestao-tempos">
          <div>
            <dt>Abertura até a resolução</dt>
            <dd><Tempo info={tempos.ateResolucao} /></dd>
            <dd className="texto-apoio">média de {tempos.ateResolucao.n} de {tempos.ateResolucao.base} resolvidas com data de resolução</dd>
          </div>
          <div>
            <dt>Abertura até o primeiro encaminhamento</dt>
            <dd><Tempo info={tempos.ateEncaminhamento} /></dd>
            <dd className="texto-apoio">média de {tempos.ateEncaminhamento.n} de {tempos.ateEncaminhamento.base} ocorrências com encaminhamento registrado</dd>
          </div>
          <div>
            <dt>Duração de uma visita</dt>
            <dd><Tempo info={tempos.duracaoVisita} /></dd>
            <dd className="texto-apoio">média de {tempos.duracaoVisita.n} de {tempos.duracaoVisita.base} visitas concluídas</dd>
          </div>
        </dl>
      </section>

      <section className="cartao" aria-labelledby="gestao-tecnicos">
        <h3 id="gestao-tecnicos">Carga das equipes de campo</h3>
        <p className="texto-apoio mb-2">Chamados ativos por técnico, em ordem alfabética: distribuição do trabalho, não desempenho.</p>
        <div className="tabela-rolagem">
          <table className="tabela-gestao">
            <thead>
              <tr><th scope="col">Técnico</th><th scope="col">Especialidade</th><th scope="col" className="num">Ativas</th><th scope="col" className="num">Em atendimento</th><th scope="col" className="num">Resolvidas</th></tr>
            </thead>
            <tbody>
              {porTecnico.map(({ tecnico, ativas, emAtendimento, resolvidas }) => (
                <tr key={tecnico.id}>
                  <th scope="row">{tecnico.name}</th>
                  <td data-rotulo="Especialidade">{tecnico.specialty}</td>
                  <td className="num" data-rotulo="Ativas">{ativas}</td>
                  <td className="num" data-rotulo="Em atendimento">{emAtendimento}</td>
                  <td className="num" data-rotulo="Resolvidas">{resolvidas}</td>
                </tr>
              ))}
              <tr className={ind.semResponsavelAtivas ? 'gestao-linha-alerta' : ''}>
                <th scope="row">Sem responsável</th>
                <td data-rotulo="Especialidade">—</td>
                <td className="num" data-rotulo="Ativas">{ind.semResponsavelAtivas}</td>
                <td className="num" data-rotulo="Em atendimento">—</td>
                <td className="num" data-rotulo="Resolvidas">—</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="cartao" aria-labelledby="gestao-equipamentos">
        <h3 id="gestao-equipamentos">Equipamentos com mais ocorrências</h3>
        <p className="texto-apoio mb-2">Reincidência confirmada é um vínculo registrado por uma pessoa; não prova a mesma causa técnica.</p>
        <div className="tabela-rolagem">
          <table className="tabela-gestao">
            <thead>
              <tr>
                <th scope="col">Equipamento</th><th scope="col">Prédio</th><th scope="col" className="num">Ocorrências</th>
                <th scope="col" className="num">Ativas</th><th scope="col" className="num">Reincidências confirmadas</th><th scope="col">Último relato</th><th scope="col"><span className="visually-hidden">Ação</span></th>
              </tr>
            </thead>
            <tbody>
              {equipamentosComOcorrencia.map(({ equipamento: e, predio, total, ativas, reincidencias, ultimaEm }) => (
                <tr key={e.id}>
                  <th scope="row"><span className="codigo">{e.code}</span> <span className="texto-apoio">{e.label}</span></th>
                  <td data-rotulo="Prédio">{predio?.name ?? 'Não informado'}</td>
                  <td className="num" data-rotulo="Ocorrências">{total}</td>
                  <td className="num" data-rotulo="Ativas">{ativas}</td>
                  <td className="num" data-rotulo="Reincidências confirmadas">{reincidencias}</td>
                  <td data-rotulo="Último relato">{formatarData(ultimaEm)}</td>
                  <td className="gestao-acao">
                    <button type="button" className="btn-link-inline" onClick={() => aoVerHistorico(e.id)}>
                      Ver histórico<span className="visually-hidden"> de {e.code}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {semOcorrencia > 0 && <p className="texto-apoio mt-2 mb-0">{semOcorrencia} {semOcorrencia === 1 ? 'equipamento sem ocorrências' : 'equipamentos sem ocorrências'} no registro.</p>}
      </section>
    </div>
  );
}
