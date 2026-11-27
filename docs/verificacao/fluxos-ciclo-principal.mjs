// Ciclo principal do REPLAY, de ponta a ponta e pela interface (roteiro de revisão, não é dependência do app):
// Rafael abre uma ocorrência → consulta casos anteriores → inicia o atendimento → registra ações e resultado
// → conclui a visita → esse atendimento aparece como referência numa nova ocorrência do mesmo elevador.
// Inclui recarregar a página e o mesmo percurso de consulta no celular. Dados fictícios.
// Requer Playwright instalado à parte: npm install playwright@1.64.1 em outra pasta,
// com o app rodando (npm run dev). Uso: node fluxos-ciclo-principal.mjs http://localhost:5181/ ./capturas
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const [url = 'http://localhost:5181/', pasta = './capturas'] = process.argv.slice(2);
mkdirSync(pasta, { recursive: true });
const resultados = [];
const ok = (nome, cond, detalhe = '') => { resultados.push({ nome, ok: Boolean(cond), detalhe }); console.log(`${cond ? 'OK  ' : 'FALHA'} ${nome}${detalhe ? ` — ${detalhe}` : ''}`); };
const navegador = await chromium.launch();
const errosConsole = [];
const OC = 'oc-aur02-atual';

const ctx = await navegador.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errosConsole.push(m.text()); });
page.on('pageerror', (e) => errosConsole.push(String(e)));
const dadosSalvos = () => page.evaluate(() => JSON.parse(localStorage.getItem('replay.demo.dados')));
const texto = (sel) => page.evaluate((s) => {
  const estilo = document.createElement('style');
  estilo.textContent = '* { text-transform: none !important; }';
  document.head.append(estilo);
  const el = document.querySelector(s);
  const t = el ? el.innerText : '';
  estilo.remove();
  return t.replace(/\s+/g, ' ');
}, sel);
const foto = (nome, extra = {}) => page.screenshot({ path: `${pasta}/${nome}.png`, animations: 'disabled', ...extra });
const escolher = (legenda, opcao) => page.click(`dialog[open] fieldset:has(legend:has-text("${legenda}")) label:has-text("${opcao}")`);
const cartao = (codigo) => `.lista-anteriores > li[data-codigo="${codigo}"]`;
async function registrar(tipo, descricao) {
  await page.click(`.composer .segmento:has-text("${tipo}")`);
  await page.fill('.composer textarea', descricao);
  await page.click('.composer button[type=submit]');
  await page.waitForFunction((d) => [...document.querySelectorAll('.linha-tempo .evento-desc')].some((e) => e.textContent.includes(d)), descricao);
}

const OBS = 'Porta do térreo para a cerca de 2 cm do batente e reabre; relato da portaria confirmado na verificação.';
const INTERV = 'Limpeza do trilho da soleira do térreo e reaperto do suporte do sensor de porta (registro fictício).';
const RESULTADO = 'Porta fechou e o elevador partiu normalmente em 10 ciclos observados.';
const PEND = 'Acompanhar novos chamados de porta no térreo nos próximos dias.';

// ---------------------------------------------------------------- 1. Rafael abre a ocorrência
await page.goto(url);
await page.waitForSelector('.caso-tecnico');
await page.click('.minha-fila .item-fila:has-text("OC-2026-0007")');
await page.waitForURL(`**#/meus-atendimentos/${OC}`);
ok('1. Rafael abre o chamado do AUR-02 em Meus atendimentos', (await texto('.faixa-visao')).includes('Visão de Rafael') &&
  (await texto('.caso-tecnico h2')).includes('Porta não fecha e o elevador não parte'));

// ---------------------------------------------------------------- 2. consulta casos anteriores
const anteriores1 = await texto('.anteriores');
ok('2. consulta os casos anteriores do mesmo elevador, com o que foi feito e o resultado', (await page.$$('.lista-anteriores > li')).length === 2 &&
  anteriores1.includes('Substituição do cabo do sensor de porta') && anteriores1.includes('Sem reabertura nos ciclos testados'));
await page.click(`${cartao('OC-2026-0003')} >> text=Abrir REPLAY de OC-2026-0003`);
await page.waitForSelector('.linha-replay');
await page.click('.btn-voltar');
await page.waitForSelector('.caso-tecnico');
ok('2. abre o REPLAY de um anterior e volta ao caso', page.url().endsWith(`#/meus-atendimentos/${OC}`));

// ---------------------------------------------------------------- 3. inicia o atendimento e registra
await page.click('.faixa-caso >> text=Iniciar visita');
await page.waitForSelector('.atendimento .composer');
await registrar('Observação', OBS);
await registrar('Intervenção', INTERV);
ok('3. inicia a visita e registra observação e intervenção, com os anteriores ao lado',
  (await texto('.linha-tempo')).includes(INTERV) && (await texto('.atendimento-lateral .anteriores')).includes('OC-2026-0003'));

// ---------------------------------------------------------------- 4. conclui a visita (sem resolver)
await page.click('text=Concluir visita…');
await page.waitForSelector('dialog[open] .form-conclusao');
await escolher('Houve intervenção', 'Sim');
await page.selectOption('dialog[open] select[name=resultCode]', 'restabelecido');
await page.fill('dialog[open] textarea[name=resultado]', RESULTADO);
await escolher('Ficou alguma pendência', 'Sim');
await page.fill('dialog[open] textarea[name=novaPendencia]', PEND);
ok('4. o diálogo deixa claro que concluir a visita não resolve a ocorrência', (await texto('dialog[open]')).includes('Concluir a visita não resolve a ocorrência. Ela ficará Pendente'));
await foto('38-ciclo-concluir-visita');
await page.click('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
let d = await dadosSalvos();
let oc = d.occurrences.find((o) => o.id === OC);
ok('4. visita concluída; a ocorrência fica Pendente, sem data de resolução', oc.status === 'Pendente' && !oc.resolvedAt &&
  d.visits.find((v) => v.occurrenceId === OC).status === 'Concluída com pendência');
ok('4. com pendência aberta, "Resolver" não é oferecido', !(await page.isVisible('.atendimento >> text=Resolver ocorrência…')));

await page.click('.atendimento .btn-voltar');
await page.waitForSelector('.caso-tecnico');
const seu = await texto('.seu-atendimento');
ok('4. no caso: a visita com resultado e a pendência continuam visíveis', seu.includes('Restabelecido na verificação') && seu.includes(PEND) && seu.includes('Aberta'));
ok('4. o chamado continua na fila de Rafael como Pendente', (await texto('.minha-fila')).includes('OC-2026-0007') && (await texto('.faixa-caso')).includes('Pendente'));

await page.reload();
await page.waitForSelector('.seu-atendimento .lista-visitas');
ok('4. depois de recarregar, a visita, o resultado e a pendência continuam', (await texto('.seu-atendimento')).includes(RESULTADO) && (await texto('.seu-atendimento')).includes(PEND));

// ---------------------------------------------------------------- 5. o problema é relatado de novo no mesmo elevador
await page.click('nav >> text=Operação');
await page.click('header >> text=Registrar ocorrência');
await page.selectOption('dialog[open] select[name=buildingId]', { label: 'Edifício Aurora' });
await page.selectOption('dialog[open] select[name=equipmentId]', { label: 'AUR-02 · Elevador social 2' });
await page.selectOption('dialog[open] select[name=category]', 'Porta');
await page.fill('dialog[open] input[name=summary]', 'Porta volta a não fechar no térreo');
await page.fill('dialog[open] textarea[name=description]', 'Portaria informou que a porta do térreo do AUR-02 voltou a não fechar. Ninguém dentro da cabine.');
await page.check('dialog[open] input[name=peopleTrappedReported][value="Não"]');
await page.check('dialog[open] input[name=priority][value="Alta"]');
await page.click('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
await page.click('.detalhe >> text=Encaminhar técnico');
await page.check('dialog[open] input[name=tecnico][value=tec-rafael]');
await page.click('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
d = await dadosSalvos();
const nova = d.occurrences.at(-1);
const vinculosAntes = d.recurrenceLinks.length;
ok('5. nova ocorrência do AUR-02 registrada e encaminhada a Rafael', nova.code === 'OC-2026-0008' && nova.technicianId === 'tec-rafael');

// ---------------------------------------------------------------- 6. o atendimento concluído aparece como referência
await page.click('nav >> text=Meus atendimentos');
await page.click('.minha-fila .item-fila:has-text("OC-2026-0008")');
await page.waitForSelector(cartao('OC-2026-0007'));
const ref = await texto(cartao('OC-2026-0007'));
ok('6. o atendimento de Rafael aparece como referência no caso novo', ref.includes('Registro mais recente deste equipamento') && ref.includes('Rafael') &&
  ref.includes(INTERV) && ref.includes(`Restabelecido na verificação. ${RESULTADO}`));
ok('6. a ocorrência anterior aparece como não resolvida, com a pendência visível', ref.includes('Situação hoje Pendente: a visita foi concluída, mas a ocorrência não foi resolvida') &&
  ref.includes(`Aberta: ${PEND}`) && (await texto('.pendencias-anteriores')).includes(`OC-2026-0007: ${PEND}`));
ok('6. o retorno aparece no histórico, sem afirmar falha da intervenção', ref.includes('Novo relato no mesmo equipamento: OC-2026-0008 (o caso atual)') &&
  ref.includes('OC-2026-0007 ainda não estava resolvida') && ref.includes('Sem vínculo confirmado: isso não indica, por si só, que a intervenção anterior falhou.'));
const todoTexto = await texto('.caso-tecnico');
ok('6. nenhuma frase afirma que a intervenção falhou', (todoTexto.match(/falhou/g) || []).length === (todoTexto.match(/não indica, por si só, que a intervenção anterior falhou/g) || []).length);
ok('6. nenhum vínculo é criado automaticamente', (await dadosSalvos()).recurrenceLinks.length === vinculosAntes && (await texto('.bloco-reincidencia')).includes('Nenhum antecedente confirmado'));
ok('6. o registro anterior a ele também mostra o novo relato que veio depois', (await texto(cartao('OC-2026-0003'))).includes('Novo relato no mesmo equipamento: OC-2026-0007'));
await foto('39-ciclo-caso-novo-referencia', { fullPage: true });

// REPLAY e comparação a partir da referência, voltando ao caso novo
await page.click(`${cartao('OC-2026-0007')} >> text=Abrir REPLAY de OC-2026-0007`);
await page.waitForSelector('.linha-replay');
await page.click('[aria-label="Último registro"]');
const replay = await texto('.painel-contexto');
ok('6. REPLAY do atendimento de Rafael: visita concluída, pendência aberta, sem resolução', replay.includes('Situação nessa etapa Pendente') && replay.includes(PEND) && replay.includes('Restabelecido na verificação'));
await foto('40-ciclo-replay-da-referencia');
await page.click('.btn-voltar');
await page.waitForSelector('.caso-tecnico');
ok('6. voltar do REPLAY retorna ao caso novo', page.url().endsWith(`#/meus-atendimentos/${nova.id}`));
await page.click(`${cartao('OC-2026-0007')} >> text=Comparar com o caso atual`);
await page.waitForSelector('.tabela-comparacao');
const comp = await texto('.comparacao');
ok('6. comparação do atendimento anterior com o caso novo', comp.includes('OC-2026-0007 e OC-2026-0008') && comp.includes(INTERV) && comp.includes('Nenhuma visita registrada'));
await page.click('.btn-voltar');
await page.waitForSelector('.caso-tecnico');

// histórico do equipamento
await page.click('.anteriores >> text=Histórico completo do AUR-02');
await page.waitForSelector('.historico-equipamento');
const hist = await texto('.historico-equipamento');
ok('6. histórico do equipamento: retorno confirmado e novo relato sem vínculo ficam distintos', hist.includes('Reincidência confirmada por Coordenação técnica') &&
  hist.includes('Novo relato de porta no AUR-02') && hist.includes('depois da última visita de OC-2026-0007 (OC-2026-0007 ainda não estava resolvida)'));
await page.click(`.hist-item:has-text("OC-2026-0008")`);
await page.locator('.hist-item:has-text("OC-2026-0008")').scrollIntoViewIfNeeded();
await foto('41-ciclo-historico-equipamento');
await page.click('.btn-voltar');
await page.waitForSelector('.caso-tecnico');
ok('6. voltar do histórico retorna ao caso novo', page.url().endsWith(`#/meus-atendimentos/${nova.id}`));

// recarregar no caso novo
await page.reload();
await page.waitForSelector(cartao('OC-2026-0007'));
ok('7. depois de recarregar, a referência, a pendência e o novo relato continuam', (await texto(cartao('OC-2026-0007'))).includes(PEND) &&
  (await texto(cartao('OC-2026-0007'))).includes('Novo relato no mesmo equipamento: OC-2026-0008'));
d = await dadosSalvos();
oc = d.occurrences.find((o) => o.id === OC);
ok('7. recarregar não alterou nada: anterior Pendente, sem vínculo novo, 8 ocorrências', oc.status === 'Pendente' && d.recurrenceLinks.length === vinculosAntes && d.occurrences.length === 8);

// ---------------------------------------------------------------- 8. celular
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${url}#/meus-atendimentos`);
await page.waitForSelector('.minha-fila .item-fila');
ok('8. celular: a fila de Rafael mostra o chamado novo e o anterior ainda pendente', (await texto('.minha-fila')).includes('OC-2026-0008') && (await texto('.minha-fila')).includes('OC-2026-0007'));
await foto('42-ciclo-celular-fila');
await page.click('.minha-fila .item-fila:has-text("OC-2026-0008")');
await page.waitForSelector(cartao('OC-2026-0007'));
ok('8. celular: o caso novo mostra a referência com a pendência, sem rolagem horizontal',
  (await texto(cartao('OC-2026-0007'))).includes(PEND) && (await page.evaluate(() => document.documentElement.scrollWidth)) <= 390);
await page.locator(cartao('OC-2026-0007')).scrollIntoViewIfNeeded();
await foto('43-ciclo-celular-referencia');
await page.click(`${cartao('OC-2026-0007')} >> text=Abrir REPLAY de OC-2026-0007`);
await page.waitForSelector('.linha-replay');
await page.click('.btn-voltar');
await page.waitForSelector('.caso-tecnico');
ok('8. celular: REPLAY da referência e volta ao caso', page.url().endsWith(`#/meus-atendimentos/${nova.id}`));
await page.click('.faixa-caso >> text=Iniciar visita');
await page.waitForSelector('.atendimento .composer');
await page.fill('.composer textarea', 'Rascunho no celular: conferindo a porta do térreo.');
await page.click('.troca-secao >> text=Atendimentos anteriores');
ok('8. celular: durante a nova visita, a referência fica a uma troca de seção', (await texto('.parte-contexto')).includes('OC-2026-0007') && (await texto('.parte-contexto')).includes(PEND));
await foto('44-ciclo-celular-visita-referencia');
await page.click('.troca-secao >> text=Registro da visita');
ok('8. celular: o rascunho continua ao voltar ao registro', (await page.inputValue('.composer textarea')) === 'Rascunho no celular: conferindo a porta do térreo.');
ok('8. celular: sem rolagem horizontal no registro da visita', (await page.evaluate(() => document.documentElement.scrollWidth)) <= 390);

ok('console sem erros no ciclo', errosConsole.length === 0, errosConsole.slice(0, 3).join(' | '));
await navegador.close();
const falhas = resultados.filter((r) => !r.ok).length;
console.log(`\n${resultados.length - falhas}/${resultados.length} verificações OK`);
process.exit(falhas ? 1 : 0);
