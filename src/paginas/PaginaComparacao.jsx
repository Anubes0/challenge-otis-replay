import { useEffect, useRef, useState } from 'react';
import { servicoReplay } from '../servicos/replayService.js';
import { formatarDataHora } from '../regras/datas.js';
import TabelaComparacao from '../componentes/Comparacao.jsx';

// Comparação pontual de duas ocorrências do mesmo equipamento (#/comparar/<a>/<b>).
export default function PaginaComparacao({ idA, idB, versao, rotuloVoltar, aoVoltar, aoAbrirReplay, aoAbrirDetalhe }) {
  const [comparacao, setComparacao] = useState(null);
  const [erro, setErro] = useState(null);
  const tituloRef = useRef(null);

  useEffect(() => {
    let ativo = true;
    servicoReplay.compararOcorrencias(idA, idB)
      .then((c) => { if (ativo) { setComparacao(c); setErro(null); } })
      .catch((falha) => { if (ativo) setErro(falha); });
    return () => { ativo = false; };
  }, [idA, idB, versao]);

  useEffect(() => { if (comparacao) tituloRef.current?.focus(); }, [comparacao]);

  const voltar = <button type="button" className="btn-voltar" onClick={aoVoltar}><i className="bi bi-arrow-left" aria-hidden="true" /> {rotuloVoltar}</button>;
  if (erro) {
    return <>{voltar}<div className="estado-erro" role="alert"><h2>Não foi possível comparar</h2><p className="mb-0">{erro.message}</p></div></>;
  }
  if (!comparacao) return <p className="texto-apoio py-4">Carregando a comparação…</p>;
  const { anterior, posterior, equipamento, vinculos } = comparacao;

  return (
    <article className="comparacao" aria-labelledby="comparacao-titulo">
      {voltar}
      <header className="atendimento-cabecalho">
        <p className="detalhe-rotulo">Comparação · {equipamento?.code} · {equipamento?.label}</p>
        <h2 id="comparacao-titulo" ref={tituloRef} tabIndex={-1}>{anterior.ocorrencia.code} e {posterior.ocorrencia.code}</h2>
      </header>
      <p className="nota-aviso">
        <i className="bi bi-info-circle" aria-hidden="true" />
        <span>
          Fatos registrados lado a lado. Os tempos medem coisas diferentes: abertura até resolução, duração de cada visita e espera registrada.
          Dado ausente aparece como ausente, nunca como zero. Não há nota, ranking de técnico nem conclusão sobre causa ou melhor reparo.
        </span>
      </p>
      {vinculos.length > 0 && vinculos.map(({ vinculo, estado }) => (
        <p key={vinculo.id} className="nota-vinculo">
          <i className="bi bi-link-45deg" aria-hidden="true" /> Vínculo de reincidência {estado === 'Ativo' ? 'ativo' : 'invalidado'}: confirmado por {vinculo.confirmedBy} em {formatarDataHora(vinculo.confirmedAt)}.
          {' '}Justificativa: {vinculo.reason}
          {estado === 'Invalidado' && <> Invalidado em {formatarDataHora(vinculo.invalidatedAt)}: {vinculo.invalidationReason}</>}
        </p>
      ))}
      <div className="cartao p-0 tabela-rolagem">
        <TabelaComparacao anterior={anterior} posterior={posterior} />
      </div>
      <div className="d-flex flex-wrap gap-2 mt-3">
        {[anterior, posterior].map((r) => (
          <span key={r.ocorrencia.id} className="d-inline-flex align-items-center gap-2 me-3">
            <button type="button" className="btn btn-contorno btn-sm" onClick={() => aoAbrirReplay(r.ocorrencia.id)}>REPLAY de {r.ocorrencia.code}</button>
            <button type="button" className="btn-link-inline" onClick={() => aoAbrirDetalhe(r.ocorrencia.id)}>Detalhe de {r.ocorrencia.code}</button>
          </span>
        ))}
      </div>
    </article>
  );
}
