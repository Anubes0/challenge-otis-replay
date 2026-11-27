// Verificação de ponta a ponta da correção de foco: o REPLAY centrado no técnico (roteiro de revisão,
// não é dependência do app). Segue os 11 passos de verificação do pacote, mais o cenário de demonstração
// em dados gravados antes da correção.
// Requer Playwright instalado à parte: npm install playwright@1.64.1 em outra pasta,
// com o app rodando (npm run dev). Uso: node fluxos-foco-tecnico.mjs http://localhost:5181/ ./capturas
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const [url = 'http://localhost:5181/', pasta = './capturas'] = process.argv.slice(2);
mkdirSync(pasta, { recursive: true });
const resultados = [];
const ok = (nome, cond, detalhe = '') => { resultados.push({ nome, ok: Boolean(cond), detalhe }); console.log(`${cond ? 'OK  ' : 'FALHA'} ${nome}${detalhe ? ` — ${detalhe}` : ''}`); };
const navegador = await chromium.launch();
const errosConsole = [];
const OC = 'oc-aur02-atual';
let d;

async function nova(viewport, endereco = '') {
  const ctx = await navegador.newContext({ viewport, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errosConsole.push(m.text()); });
  page.on('pageerror', (e) => errosConsole.push(String(e)));
  await page.goto(url + endereco);
  return { ctx, page };
}
const dadosSalvos = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('replay.demo.dados')));
const texto = (page, sel) => page.evaluate((s) => {
  const estilo = document.createElement('style');
  estilo.textContent = '* { text-transform: none !important; }';
  document.head.append(estilo);
  const el = document.querySelector(s);
  const t = el ? el.innerText : '';
  estilo.remove();
  return t.replace(/\s+/g, ' ');
}, sel);
const foto = (page, nome, extra = {}) => page.screenshot({ path: `${pasta}/${nome}.png`, animations: 'disabled', ...extra });
const codigosDaFila = (page) => page.$$eval('.minha-fila .item-fila .codigo', (els) => els.map((e) => e.textContent));
const larguraDaPagina = (page) => page.evaluate(() => document.documentElement.scrollWidth);
async function contarAnteriores(p) { await p.waitForSelector('.lista-anteriores'); return (await p.$$('.lista-anteriores > li')).length; }

// ================================================================ desktop
const { ctx, page } = await nova({ width: 1440, height: 900 });
await page.waitForSelector('.caso-tecnico');

// 1. entrada sem endereço
ok('1. sem endereço, abre Meus atendimentos na visão de Rafael', (await texto(page, 'h1')) === 'Meus atendimentos' &&
  (await texto(page, '.faixa-visao')).includes('Visão de Rafael') && (await texto(page, '.faixa-visao')).includes('Não é login'));
ok('1. menu prioriza Meus atendimentos e põe a Operação como apoio', (await page.$$eval('.nav-area', (els) => els.map((e) => e.textContent.trim()))).join(' | ').startsWith('Meus atendimentos') &&
  (await texto(page, '.barra-lateral')).includes('Apoio'));
ok('1. "Registrar ocorrência" não é a ação principal da visão do técnico', !(await page.isVisible('header >> text=Registrar ocorrência')));

// 2. fila pessoal
const fila = await codigosDaFila(page);
ok('2. fila de Rafael: só os chamados dele, por prioridade', fila.join(',') === 'OC-2026-0007,OC-2026-0004', fila.join(','));
ok('2. o chamado de emergência da Camila não é aberto como de Rafael', !fila.includes('OC-2026-0006') && !(await texto(page, '.caso-tecnico')).includes('OC-2026-0006'));

// 3. caso atual do AUR-02
await page.click('.minha-fila .item-fila:has-text("OC-2026-0007")');
await page.waitForURL(`**#/meus-atendimentos/${OC}`);
const caso = await texto(page, '.caso-tecnico');
ok('3. o caso mostra problema, equipamento, prédio e condições relatadas', caso.includes('Porta não fecha e o elevador não parte') &&
  caso.includes('AUR-02') && caso.includes('Edifício Aurora') && caso.includes('Pessoas retidas Não'));

// 4. atendimentos anteriores logo depois do resumo, sem ir a outra área
const anteriores = await texto(page, '.anteriores');
const ordemSecoes = await page.$$eval('.caso-tecnico > *', (els) => els.map((e) => e.className.split(' ')[0]));
ok('4. "Atendimentos anteriores que podem ajudar" vem logo depois do resumo atual', ordemSecoes.indexOf('anteriores') === ordemSecoes.indexOf('resumo-atual') + 1, ordemSecoes.join(' > '));
ok('4. pelo menos dois registros anteriores do AUR-02, com intervenção e resultado', (await page.$$('.lista-anteriores > li')).length >= 2 &&
  anteriores.includes('Substituição do cabo do sensor de porta') && anteriores.includes('Limpeza da soleira e ajuste do sensor de porta do 4º andar') &&
  anteriores.includes('A porta fechou normalmente nos testes feitos durante a visita'));
ok('4. motivo factual visível, sem porcentagem nem pontuação', anteriores.includes('Mesmo equipamento · relato de porta') && !/%|pontua/i.test(anteriores));
ok('4. quem atendeu, quando, pendência e o que aconteceu depois', anteriores.includes('Camila') && anteriores.includes('Bruno') &&
  anteriores.includes('Acompanhar novos chamados de porta') && anteriores.includes('Retorno confirmado em OC-2026-0003'));
ok('4. não exige vínculo confirmado para consultar', (await texto(page, '.bloco-reincidencia')).includes('Nenhum antecedente confirmado'));
await foto(page, '30-meus-atendimentos-rafael');
await foto(page, '31-caso-aur02-anteriores', { fullPage: true });

// 5. REPLAY de um anterior e volta ao caso
await page.click('.lista-anteriores > li:has-text("OC-2026-0002") >> text=Abrir REPLAY de OC-2026-0002');
await page.waitForSelector('.linha-replay');
ok('5. REPLAY do registro anterior abre a partir do caso', page.url().endsWith('#/replay/oc-aur02-anterior') && (await texto(page, '.btn-voltar')).includes('Voltar ao caso OC-2026-0007'));
await page.click('[aria-label="Último registro"]');
await foto(page, '32-replay-do-anterior');
await page.click('.btn-voltar');
await page.waitForSelector('.caso-tecnico');
ok('5. voltar retorna ao caso atual de Rafael', page.url().endsWith(`#/meus-atendimentos/${OC}`) && (await texto(page, '.caso-tecnico h2')).includes('Porta não fecha e o elevador não parte'));

// 6. comparação e volta
await page.click('.lista-anteriores > li:has-text("OC-2026-0003") >> text=Comparar com o caso atual');
await page.waitForSelector('.tabela-comparacao');
ok('6. compara o anterior com o caso atual', (await texto(page, '.comparacao h2')).includes('OC-2026-0003 e OC-2026-0007'));
await page.click('.btn-voltar');
await page.waitForSelector('.caso-tecnico');
ok('6. voltar da comparação retorna ao caso', page.url().endsWith(`#/meus-atendimentos/${OC}`));

// 7. iniciar visita, consultar contexto e REPLAY sem perder o rascunho
await page.click('.faixa-caso >> text=Iniciar visita');
await page.waitForSelector('.atendimento .composer');
const RASCUNHO = 'Rascunho: porta do térreo com folga visível no trilho (ainda não salvo).';
await page.fill('.composer textarea', RASCUNHO);
ok('7. o registro da visita mostra os atendimentos anteriores ao lado', (await texto(page, '.atendimento-lateral .anteriores')).includes('OC-2026-0003'));
await foto(page, '33-atendimento-com-contexto');
await page.click('.atendimento-lateral .anteriores >> text=Abrir REPLAY de OC-2026-0003');
await page.waitForSelector('.linha-replay');
ok('7. do registro da visita, o REPLAY volta para o registro', (await texto(page, '.btn-voltar')).includes('Voltar para o registro da visita'));
await page.click('.btn-voltar');
await page.waitForSelector('.atendimento .composer');
ok('7. o rascunho continua no campo depois de consultar o REPLAY', (await page.inputValue('.composer textarea')) === RASCUNHO);
await page.click('.atendimento .btn-voltar');
await page.waitForSelector('.caso-tecnico');
ok('7. do registro, voltar leva ao caso; a visita aparece como em andamento', page.url().endsWith(`#/meus-atendimentos/${OC}`) &&
  (await texto(page, '.faixa-caso')).includes('em andamento') && await page.isVisible('.faixa-caso >> text=Continuar visita'));
await page.click('.faixa-caso >> text=Continuar visita');
await page.waitForSelector('.atendimento .composer');
ok('7. continuar visita mantém o rascunho', (await page.inputValue('.composer textarea')) === RASCUNHO);
d = await dadosSalvos(page);
ok('7. o rascunho não foi gravado como registro', !d.events.some((e) => e.description === RASCUNHO));
await page.click('.composer button[type=submit]');
await page.waitForFunction((t) => [...document.querySelectorAll('.linha-tempo .evento-desc')].some((e) => e.textContent.includes(t)), RASCUNHO);
ok('7. o registro salvo continua funcionando', (await page.inputValue('.composer textarea')) === '');

// em largura intermediária, a troca de seção não desmonta o formulário
await page.setViewportSize({ width: 1100, height: 900 });
await page.fill('.composer textarea', 'Outro rascunho em andamento.');
await page.click('.troca-secao >> text=Atendimentos anteriores');
ok('7. troca explícita para os atendimentos anteriores', await page.isVisible('.parte-contexto .anteriores') && !(await page.isVisible('.composer textarea')));
await page.click('.troca-secao >> text=Registro da visita');
ok('7. voltar ao registro mantém o texto digitado', (await page.inputValue('.composer textarea')) === 'Outro rascunho em andamento.');
await page.setViewportSize({ width: 1440, height: 900 });

// 8. equipamentos sem histórico
await page.click('nav >> text=Meus atendimentos');
await page.click('.minha-fila .item-fila:has-text("OC-2026-0004")');
await page.waitForSelector('.anteriores');
ok('8. chamado de Rafael num equipamento sem histórico: estado claro', (await texto(page, '.anteriores')).includes('Sem atendimentos anteriores registrados para o ALA-01'));
await page.click('nav >> text=Histórico de equipamentos');
await page.click('.grupo-predio .item-fila:has-text("ALA-02")');
ok('8. equipamento sem ocorrências na consulta do histórico', (await texto(page, '.coluna-detalhe')).includes('Sem ocorrências registradas para este equipamento'));

// 9. Operação continua: cadastro e despacho
await page.click('nav >> text=Operação');
await page.waitForSelector('.item-fila');
ok('9. Operação identificada como apoio, com registrar ocorrência', (await texto(page, '.cabecalho')).includes('Visão de apoio') && await page.isVisible('header >> text=Registrar ocorrência'));
await page.click('header >> text=Registrar ocorrência');
await page.selectOption('dialog[open] select[name=buildingId]', { label: 'Edifício Aurora' });
await page.selectOption('dialog[open] select[name=equipmentId]', { label: 'AUR-01 · Elevador social 1' });
await page.selectOption('dialog[open] select[name=category]', 'Parada');
await page.fill('dialog[open] input[name=summary]', 'Elevador parado no 3º andar');
await page.fill('dialog[open] textarea[name=description]', 'Portaria informou que o AUR-01 parou no 3º andar com a porta fechada.');
await page.check('dialog[open] input[name=peopleTrappedReported][value="Não"]');
await page.check('dialog[open] input[name=priority][value="Normal"]');
await page.click('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
await page.click('.detalhe >> text=Encaminhar técnico');
await page.check('dialog[open] input[name=tecnico][value=tec-rafael]');
await page.click('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
d = await dadosSalvos(page);
const nova8 = d.occurrences.at(-1);
ok('9. cadastro e encaminhamento continuam na Operação', nova8.code === 'OC-2026-0008' && nova8.technicianId === 'tec-rafael');
await page.click('nav >> text=Meus atendimentos');
await page.waitForSelector('.minha-fila .item-fila');
ok('9. o chamado encaminhado aparece na fila de Rafael', (await codigosDaFila(page)).includes('OC-2026-0008'));

// 10. recarregar: visão, seleção e nada duplicado; trocar de técnico limpa a seleção
await page.click('.minha-fila .item-fila:has-text("OC-2026-0007")');
const antesReload = (await dadosSalvos(page)).occurrences.length;
await page.reload();
await page.waitForSelector('.caso-tecnico');
ok('10. recarregar mantém a visão de Rafael e o caso aberto', (await texto(page, '.faixa-visao')).includes('Visão de Rafael') && (await texto(page, '.caso-tecnico h2')).includes('Porta não fecha'));
ok('10. recarregar não cria registros', (await dadosSalvos(page)).occurrences.length === antesReload);
await page.selectOption('#tecnico-visao', 'tec-camila');
await page.waitForFunction(() => document.querySelector('.faixa-visao')?.textContent.includes('Visão de Camila'));
await page.waitForSelector('.caso-tecnico');
ok('10. trocar para Camila limpa a seleção de Rafael e mostra só os chamados dela', !page.url().includes(OC) && (await codigosDaFila(page)).join(',') === 'OC-2026-0006' &&
  (await texto(page, '.caso-tecnico h2')).includes('Elevador parado entre o 6º e o 7º andar'));
await page.reload();
await page.waitForSelector('.faixa-visao');
ok('10. a visão escolhida (Camila) sobrevive ao recarregar', (await texto(page, '.faixa-visao')).includes('Visão de Camila'));
await page.goto(`${url}#/meus-atendimentos/${OC}`);
await page.waitForSelector('.caso-area h2');
ok('10. endereço de um caso de Rafael na visão da Camila não é apresentado como dela', (await texto(page, '.caso-area')).includes('não está atribuída a Camila'));
await page.selectOption('#tecnico-visao', 'tec-luiza');
await page.waitForFunction(() => document.querySelector('.faixa-visao')?.textContent.includes('Visão de Luiza'));
await page.waitForSelector('.minha-fila .estado-vazio');
ok('10. sem chamados atribuídos: estado claro, nenhum chamado alheio aberto', (await texto(page, '.minha-fila')).includes('Nenhum atendimento ativo atribuído a Luiza') && !(await page.isVisible('.caso-tecnico')));
await page.selectOption('#tecnico-visao', 'tec-rafael');
await page.waitForFunction(() => document.querySelector('.faixa-visao')?.textContent.includes('Visão de Rafael'));
ok('10. o cenário de demonstração não é oferecido quando Rafael já tem o caso do AUR-02', !(await page.isVisible('text=Preparar cenário de Rafael')));
await ctx.close();

// ================================================================ dados gravados antes da correção
async function comDadosAntigos(ajuste) {
  const c = await nova({ width: 1440, height: 900 });
  await c.page.waitForSelector('.visao-tecnico');
  await c.page.evaluate(ajuste);
  await c.page.reload();
  await c.page.waitForSelector('.visao-tecnico');
  return c;
}
{
  // AUR-02 atual sem responsável (como ficava antes desta correção)
  const { ctx: c, page: p } = await comDadosAntigos(() => {
    const d = JSON.parse(localStorage.getItem('replay.demo.dados'));
    Object.assign(d.occurrences.find((o) => o.id === 'oc-aur02-atual'), { status: 'Aberta', technicianId: null });
    d.events = d.events.filter((e) => e.id !== 'ev-19');
    localStorage.setItem('replay.demo.dados', JSON.stringify(d));
  });
  ok('cenário: com o AUR-02 sem responsável, nada muda sozinho', (await codigosDaFila(p)).join(',') === 'OC-2026-0004');
  await p.click('.barra-lateral >> text=Preparar cenário de Rafael');
  await p.waitForSelector('dialog[open] .dialogo-acoes');
  ok('cenário: o diálogo explica o que será feito antes de confirmar', (await texto(p, 'dialog[open]')).includes('OC-2026-0007 (AUR-02) está sem responsável e será encaminhada a Rafael'));
  await foto(p, '34-cenario-de-rafael');
  await p.dblclick('dialog[open] button.btn-replay');
  await p.waitForSelector('.caso-tecnico');
  d = await dadosSalvos(p);
  ok('cenário: o AUR-02 sem responsável foi encaminhado a Rafael uma única vez', d.occurrences.find((o) => o.id === 'oc-aur02-atual').technicianId === 'tec-rafael' &&
    d.events.filter((e) => e.occurrenceId === 'oc-aur02-atual' && e.type === 'Encaminhamento').length === 1 && d.occurrences.length === 7);
  ok('cenário: Rafael vê o caso com os anteriores', (await contarAnteriores(p)) >= 2);
  ok('cenário: a ação deixa de ser oferecida', !(await p.isVisible('text=Preparar cenário de Rafael')));
  await c.close();
}
{
  // AUR-02 atual de outro técnico: preservar e criar um caso fictício identificado
  const { ctx: c, page: p } = await comDadosAntigos(() => {
    const d = JSON.parse(localStorage.getItem('replay.demo.dados'));
    d.occurrences.find((o) => o.id === 'oc-aur02-atual').technicianId = 'tec-camila';
    d.events.find((e) => e.id === 'ev-19').metadata.tecnicoNovoId = 'tec-camila';
    localStorage.setItem('replay.demo.dados', JSON.stringify(d));
  });
  await p.click('.barra-lateral >> text=Preparar cenário de Rafael');
  await p.waitForSelector('dialog[open] .dialogo-acoes');
  ok('cenário: caso de outra pessoa é preservado e o diálogo diz isso', (await texto(p, 'dialog[open]')).includes('OC-2026-0007 continua com o responsável atual'));
  await p.click('dialog[open] button.btn-replay');
  await p.waitForSelector('.caso-tecnico');
  d = await dadosSalvos(p);
  ok('cenário: caso fictício identificado criado para Rafael; o da Camila intacto', d.occurrences.length === 8 &&
    d.occurrences.at(-1).summary.includes('caso fictício de demonstração') && d.occurrences.at(-1).technicianId === 'tec-rafael' &&
    d.occurrences.find((o) => o.id === 'oc-aur02-atual').technicianId === 'tec-camila');
  ok('cenário: o caso fictício mostra os anteriores do AUR-02', (await contarAnteriores(p)) >= 2);
  await c.close();
}

// ================================================================ 11. celular, teclado e foco
{
  const { ctx: c, page: p } = await nova({ width: 390, height: 844 });
  await p.waitForSelector('.minha-fila .item-fila');
  ok('11. celular: começa pela fila pessoal, sem caso espremido', await p.isVisible('.minha-fila') && !(await p.isVisible('.caso-tecnico')));
  ok('11. celular: sem rolagem horizontal', (await larguraDaPagina(p)) <= 390, `${await larguraDaPagina(p)}px`);
  await foto(p, '35-celular-meus-atendimentos');
  await p.focus('.minha-fila .item-fila >> nth=0');
  await p.keyboard.press('Enter');
  await p.waitForSelector('.caso-tecnico');
  ok('11. teclado: Enter no item abre o caso', p.url().endsWith(`#/meus-atendimentos/${OC}`));
  const posResumo = await p.evaluate(() => document.querySelector('.resumo-atual').getBoundingClientRect().top);
  const posAnteriores = await p.evaluate(() => document.querySelector('.anteriores').getBoundingClientRect().top);
  const posSeu = await p.evaluate(() => document.querySelector('.seu-atendimento').getBoundingClientRect().top);
  ok('11. celular: resumo e anteriores vêm antes do trabalho do técnico', posResumo < posAnteriores && posAnteriores < posSeu);
  const rolagensInternas = await p.evaluate(() => [...document.querySelectorAll('.visao-tecnico *')].filter((e) => {
    const s = getComputedStyle(e);
    return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1;
  }).length);
  ok('11. celular: a visão do técnico não tem rolagens internas concorrentes', rolagensInternas === 0, `${rolagensInternas} áreas com rolagem própria`);
  await foto(p, '36-celular-caso-com-anteriores', { fullPage: true });
  await p.click('.faixa-caso >> text=Iniciar visita');
  await p.waitForSelector('.atendimento .composer');
  await p.fill('.composer textarea', 'Rascunho no celular.');
  await p.click('.troca-secao >> text=Atendimentos anteriores');
  ok('11. celular: troca explícita para os anteriores durante a visita', await p.isVisible('.parte-contexto .lista-anteriores'));
  await foto(p, '37-celular-visita-anteriores');
  await p.click('.troca-secao >> text=Registro da visita');
  ok('11. celular: o rascunho continua ao voltar ao registro', (await p.inputValue('.composer textarea')) === 'Rascunho no celular.');
  ok('11. celular: atendimento sem rolagem horizontal', (await larguraDaPagina(p)) <= 390);
  await p.click('.atendimento .btn-voltar');
  await p.waitForSelector('.caso-tecnico');
  ok('11. foco: voltar ao caso e o botão Voltar da lista está visível', await p.isVisible('text=Voltar para meus atendimentos'));
  await c.close();
}

ok('console sem erros nos fluxos', errosConsole.length === 0, errosConsole.slice(0, 3).join(' | '));
await navegador.close();
const falhas = resultados.filter((r) => !r.ok).length;
console.log(`\n${resultados.length - falhas}/${resultados.length} verificações OK`);
process.exit(falhas ? 1 : 0);
