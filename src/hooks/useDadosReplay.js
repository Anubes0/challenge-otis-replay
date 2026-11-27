import { useCallback, useEffect, useMemo, useState } from 'react';
import { servicoReplay } from '../servicos/replayService.js';

// Carrega as listas pelo serviço e oferece mapas por id para as telas.
export function useDadosReplay() {
  const [estado, setEstado] = useState({ carregando: true, erro: null });
  const [dados, setDados] = useState({ predios: [], equipamentos: [], tecnicos: [], ocorrencias: [] });
  const [versao, setVersao] = useState(0);   // muda a cada gravação: telas dependentes recarregam

  const recarregar = useCallback(async () => {
    try {
      const [predios, equipamentos, tecnicos, ocorrencias] = await Promise.all([
        servicoReplay.listarPredios(), servicoReplay.listarEquipamentos(),
        servicoReplay.listarTecnicos(), servicoReplay.listarOcorrencias(),
      ]);
      setDados({ predios, equipamentos, tecnicos, ocorrencias });
      setEstado({ carregando: false, erro: null });
      setVersao((v) => v + 1);
    } catch (erro) {
      setEstado({ carregando: false, erro });
    }
  }, []);

  useEffect(() => { recarregar(); }, [recarregar]);

  const mapas = useMemo(() => ({
    prediosPorId: Object.fromEntries(dados.predios.map((p) => [p.id, p])),
    equipamentosPorId: Object.fromEntries(dados.equipamentos.map((e) => [e.id, e])),
    tecnicosPorId: Object.fromEntries(dados.tecnicos.map((t) => [t.id, t])),
  }), [dados]);

  return { ...estado, dados, mapas, versao, recarregar };
}
