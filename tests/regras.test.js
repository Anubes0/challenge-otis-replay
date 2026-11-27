// Testes das regras puras: filtros, ordenação da fila, contadores e carga dos técnicos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularContadores, cargaDoTecnico, filtrarOcorrencias, ordenarFila, podeEncaminhar, filtrosVazios, temFiltros } from '../src/regras/ocorrencias.js';
import { gerarExemplos } from '../src/dados/exemplos.js';

const dados = gerarExemplos(new Date('2026-10-28T14:00:00-03:00'));
const mapas = {
  equipamentosPorId: Object.fromEntries(dados.equipment.map((e) => [e.id, e])),
  prediosPorId: Object.fromEntries(dados.buildings.map((b) => [b.id, b])),
};
const filtrar = (f) => filtrarOcorrencias(dados.occurrences, { ...filtrosVazios(), ...f }, mapas).map((o) => o.id);

test('busca por código, prédio, equipamento e resumo (sem diferenciar acentos)', () => {
  const codigo = dados.occurrences.find((o) => o.id === 'oc-aur02-atual').code;
  assert.deepEqual(filtrar({ texto: codigo }), ['oc-aur02-atual']);
  assert.equal(filtrar({ texto: 'aurora' }).length, 3);
  assert.equal(filtrar({ texto: 'aur-02' }).length, 3);
  assert.deepEqual(filtrar({ texto: 'ruido' }), ['oc-ala01-ruido']);     // "Ruído" no resumo, digitado sem acento
  assert.deepEqual(filtrar({ texto: 'metálico' }), ['oc-ala01-ruido']);
  assert.deepEqual(filtrar({ texto: 'escada rolante' }), []);
});

test('filtros combinam situação, prioridade e equipamento', () => {
  assert.deepEqual(filtrar({ situacao: 'Aberta' }), []);                       // o AUR-02 atual já vem encaminhado a Rafael
  assert.deepEqual(filtrar({ situacao: 'Encaminhada', equipmentId: 'eq-aur-02' }), ['oc-aur02-atual']);
  assert.deepEqual(filtrar({ situacao: 'Encaminhada', prioridade: 'Emergência' }), ['oc-hor01-parado']);
  assert.equal(filtrar({ situacao: 'ativas' }).length, 4);
  assert.deepEqual(filtrar({ equipmentId: 'eq-aur-02', situacao: 'Resolvida' }).sort(), ['oc-aur02-anterior', 'oc-aur02-retorno']);
  assert.deepEqual(filtrar({ texto: 'horizonte', prioridade: 'Normal', situacao: 'Aberta' }), []);
  assert.equal(temFiltros(filtrosVazios()), false);
});

test('fila coloca ativas por prioridade antes dos registros resolvidos', () => {
  const fila = ordenarFila(dados.occurrences);
  assert.equal(fila[0].priority, 'Emergência');
  const primeiraResolvida = fila.findIndex((o) => o.status === 'Resolvida');
  assert.ok(fila.slice(primeiraResolvida).every((o) => o.status === 'Resolvida'));
});

test('contadores e carga são derivados dos registros', () => {
  assert.deepEqual(calcularContadores(dados.occurrences), { emAberto: 4, semResponsavel: 0, encaminhadas: 4, emAtendimento: 0, pendentes: 0, aguardandoEncerramento: 0 });
  assert.equal(cargaDoTecnico('tec-rafael', dados.occurrences), 2);   // AUR-02 atual e ruído no ALA-01
  assert.equal(cargaDoTecnico('tec-luiza', dados.occurrences), 0);   // a ocorrência antiga dela está resolvida
  assert.equal(podeEncaminhar(dados.occurrences.find((o) => o.status === 'Resolvida')), false);
});
