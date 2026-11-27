// Verificação de ponta a ponta do bloco 03 (roteiro de revisão, não é dependência do app).
// Correção de foco: a entrada do app passou a ser Meus atendimentos; este roteiro abre a Operação
// pelo endereço e o AUR-02 atual já vem encaminhado a Rafael nos exemplos.
// Tudo pela interface: monta o episódio do AUR-02 com o fluxo do bloco 02, percorre o REPLAY, confirma,
// compara e substitui um vínculo de reincidência, confere o legado e o celular.
// Requer Playwright instalado à parte: npm install playwright@1.64.1 em outra pasta,
// com o app rodando (npm run dev). Uso: node fluxos-bloco-03.mjs http://localhost:5181/ ./capturas
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const [url = 'http://localhost:5181/', pasta = './capturas'] = process.argv.slice(2);
mkdirSync(pasta, { recursive: true });
const resultados = [];
const ok = (nome, cond, detalhe = '') => { resultados.push({ nome, ok: Boolean(cond), detalhe }); console.log(`${cond ? 'OK  ' : 'FALHA'} ${nome}${detalhe ? ` — ${detalhe}` : ''}`); };
const navegador = await chromium.launch();
const errosConsole = [];
const espere = (ms) => new Promise((r) => setTimeout(r, ms));

async function nova(viewport) {
  const ctx = await navegador.newContext({ viewport, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errosConsole.push(m.text()); });
  page.on('pageerror', (e) => errosConsole.push(String(e)));
  await page.goto(`${url}#/operacao`);
  await page.waitForSelector('.item-fila');
  return { ctx, page };
}
const dadosSalvos = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('replay.demo.dados')));
const salvoBruto = (page) => page.evaluate(() => localStorage.getItem('replay.demo.dados'));
// Texto como está nos dados, sem a caixa alta aplicada pelo CSS a rótulos.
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

function png(largura, altura) {
  const linhas = Buffer.alloc((largura * 3 + 1) * altura);
  for (let y = 0; y < altura; y++) {
    const o = y * (largura * 3 + 1);
    for (let x = 0; x < largura; x++) linhas.set(((x >> 4) + (y >> 4)) % 2 ? [24, 124, 128] : [23, 53, 74], o + 1 + x * 3);
  }
  const bloco = (tipo, dados) => {
    const tamanho = Buffer.alloc(4); tamanho.writeUInt32BE(dados.length);
    const corpo = Buffer.concat([Buffer.from(tipo), dados]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(corpo));
    return Buffer.concat([tamanho, corpo, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largura, 0); ihdr.writeUInt32BE(altura, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloco('IHDR', ihdr), bloco('IDAT', deflateSync(linhas)), bloco('IEND', Buffer.alloc(0))]);
}
const IMAGEM = { name: 'imagem-ilustrativa-demonstracao.png', mimeType: 'image/png', buffer: png(320, 200) };

async function registrar(page, tipo, descricao, arquivo) {
  await page.click(`.composer .segmento:has-text("${tipo}")`);
  await page.fill('.composer textarea', descricao);
  if (arquivo) { await page.setInputFiles('.composer input[type=file]', arquivo); await page.waitForSelector('.anexo-previa'); }
  await page.click('.composer button[type=submit]');
  await page.waitForFunction((d) => [...document.querySelectorAll('.linha-tempo .evento-desc')].some((e) => e.textContent.includes(d)), descricao);
}
const escolher = (page, legenda, opcao) => page.click(`dialog[open] fieldset:has(legend:has-text("${legenda}")) label:has-text("${opcao}")`);
async function concluirVisita(page, resultCode, resultado, pendencia) {
  await page.click('text=Concluir visita…');
  await page.waitForSelector('dialog[open] .form-conclusao');
  await escolher(page, 'Houve intervenção', 'Sim');
  await page.selectOption('dialog[open] select[name=resultCode]', resultCode);
  await page.fill('dialog[open] textarea[name=resultado]', resultado);
  await escolher(page, 'Ficou alguma pendência', pendencia ? 'Sim' : 'Não');
  if (pendencia) await page.fill('dialog[open] textarea[name=novaPendencia]', pendencia);
  await page.click('dialog[open] button[type=submit]');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
}
const posicao = async (page) => Number(await page.inputValue('#replay-posicao'));
const clicarItem = (page, rotulo, n = 0) => page.click(`.ri:has(.ri-tipo:text-is("${rotulo}")) >> nth=${n} >> button`);
const contexto = (page) => texto(page, '.painel-contexto');

// ================================================================ preparar o episódio (fluxo do bloco 02, pela interface)
const { ctx, page } = await nova({ width: 1440, height: 900 });
await page.fill('#busca', 'OC-2026-0007');
await page.click('.item-fila:has-text("OC-2026-0007")');
await page.click('.bloco-atendimento >> text=Iniciar visita');
await page.waitForSelector('.atendimento .cartao-visita');
const OBS = 'Relato de falha intermitente confirmado durante o atendimento; informações complementares registradas para acompanhamento.';
const OBS_CORR = 'Relato de falha intermitente confirmado na porta do térreo; informações complementares registradas para acompanhamento.';
const INTERV1 = 'Intervenção de exemplo em termos gerais no conjunto da porta (demonstração).';
const PEND = 'Retornar com o material necessário e registrar nova verificação.';
await registrar(page, 'Observação', OBS);
await registrar(page, 'Intervenção', INTERV1, IMAGEM);
await page.selectOption('.form-espera select', 'Aguardando material');
await page.click('.form-espera button[type=submit]');
await page.waitForSelector('.espera-aberta');
await page.click(`.linha-tempo li:has-text("${OBS.slice(0, 40)}") .btn-corrigir`);
await page.fill('dialog[open] textarea[name=descricao]', OBS_CORR);
await page.fill('dialog[open] input[name=motivo]', 'Faltou indicar o andar.');
await page.click('dialog[open] >> text=Registrar correção');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
await concluirVisita(page, 'nao_restabelecido', 'A falha voltou durante a verificação; material necessário indisponível.', PEND);
await page.click('.atendimento >> text=Iniciar retorno');
await page.waitForSelector('.atendimento .cartao-visita');
await registrar(page, 'Intervenção', 'Atuação de retorno registrada com o material disponível; verificação realizada em seguida.');
await page.click('.pendencias >> text=Concluir pendência…');
await page.fill('dialog[open] textarea[name=nota]', 'Retorno realizado; verificação registrada nesta visita.');
await page.click('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
await concluirVisita(page, 'restabelecido', 'Porta abriu e fechou normalmente nos ciclos observados durante a verificação.', null);
await page.click('.atendimento >> text=Resolver ocorrência…');
await page.click('dialog[open] button.btn-replay');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
let d = await dadosSalvos(page);
const OC = 'oc-aur02-atual';
ok('preparação: episódio do AUR-02 resolvido pelo fluxo do bloco 02', d.occurrences.find((o) => o.id === OC).status === 'Resolvida' &&
  d.visits.filter((v) => v.occurrenceId === OC).length === 2 && d.waitingPeriods.length === 1 && d.attachments.length === 1);

// ================================================================ REPLAY
await page.click('.atendimento .acoes-cabecalho >> text=Abrir REPLAY');
await page.waitForSelector('.linha-replay');
ok('"Abrir REPLAY" do atendimento abre a rota própria', page.url().endsWith(`#/replay/${OC}`), page.url());
const antesConsulta = await salvoBruto(page);
const total = await page.$$eval('.linha-replay > li', (els) => els.length);
await espere(3000);
ok('sem reprodução automática ao abrir: começa no primeiro registro e fica parado', (await posicao(page)) === 1 && (await page.getAttribute('.btn-tocar', 'aria-pressed')) === 'false');
const abertura = await contexto(page);
ok('na abertura: situação Aberta, sem responsável, visitas nem resultado', abertura.includes('Situação nessa etapa Aberta') &&
  abertura.includes('Nenhum registrado até aqui') && abertura.includes('Nenhuma visita registrada até este ponto') && abertura.includes('Nenhum resultado registrado até este ponto'));
ok('situação atual (hoje) separada da situação na etapa', (await texto(page, '.replay-cabecalho')).includes('Situação atual (hoje): Resolvida'));
ok('controles de início desativados no primeiro registro', await page.isDisabled('[aria-label="Primeiro registro"]') && await page.isDisabled('[aria-label="Registro anterior"]'));
await foto(page, '19-replay-abertura');

await page.click('[aria-label="Próximo registro"]');
ok('próximo: encaminhamento traz Rafael como responsável', (await posicao(page)) === 2 && (await contexto(page)).includes('Responsável nessa etapa Rafael'));
await clicarItem(page, 'Início de visita');
ok('seleção direta: início da primeira visita, em andamento', (await contexto(page)).includes('Em andamento neste ponto') && (await contexto(page)).includes('Situação nessa etapa Em atendimento'));
await clicarItem(page, 'Observação');
ok('antes da correção, o texto original é o que aparece', (await contexto(page)).includes(OBS) && !(await contexto(page)).includes(OBS_CORR));
await clicarItem(page, 'Intervenção');
ok('intervenção com a evidência no registro selecionado', await page.isVisible('.painel-registro .miniatura img'));
await clicarItem(page, 'Observação');
ok('evidência não aparece antes do seu evento', (await contexto(page)).includes('Nenhuma imagem anexada até este ponto'));
await clicarItem(page, 'Início de espera');
ok('início da espera: aberta neste ponto', (await contexto(page)).includes('aberta neste ponto'));
await foto(page, '20-replay-espera-aberta');
await clicarItem(page, 'Correção');
const corr = await contexto(page);
ok('depois da correção: texto corrigido, com original e motivo consultáveis', corr.includes(OBS_CORR) && corr.includes('ver original e motivo'));
await page.click('.painel-contexto details.original summary');
ok('original e motivo continuam acessíveis', (await contexto(page)).includes(`Texto original: ${OBS}`) && (await contexto(page)).includes('Faltou indicar o andar.'));
await clicarItem(page, 'Conclusão de visita');
const conc1 = await contexto(page);
ok('conclusão da visita 1: Pendente, pendência aberta, espera encerrada, não resolvida', conc1.includes('Situação nessa etapa Pendente') &&
  conc1.includes(`Aberta ${PEND}`) && conc1.includes('encerrada às') && conc1.includes('Não restabelecido'));
await foto(page, '21-replay-conclusao-visita-1');
await clicarItem(page, 'Conclusão de pendência');
ok('conclusão da pendência no retorno, com a nota', (await contexto(page)).includes('Concluída') && (await contexto(page)).includes('Retorno realizado; verificação registrada nesta visita.'));
await clicarItem(page, 'Conclusão de visita', 1);
ok('resultado da segunda visita: Aguardando encerramento', (await contexto(page)).includes('Situação nessa etapa Aguardando encerramento') && (await contexto(page)).includes('Restabelecido na verificação'));
await page.click('[aria-label="Último registro"]');
ok('último: resolução, controles do fim desativados', (await posicao(page)) === total && (await contexto(page)).includes('Situação nessa etapa Resolvida') &&
  await page.isDisabled('[aria-label="Próximo registro"]'));
await clicarItem(page, 'Início de visita');
const volta = await contexto(page);
ok('voltar à primeira visita: o resultado final some do painel', !volta.includes('Restabelecido na verificação') && volta.includes('Nenhum resultado registrado até este ponto'));

// mesmo instante: Fim de espera antes da Conclusão de visita (seq)
const ordem = await page.$$eval('.linha-replay > li .ri-tipo', (els) => els.map((e) => e.textContent.trim()));
ok('registros do mesmo instante na ordem gravada', ordem.indexOf('Fim de espera') === ordem.indexOf('Conclusão de visita') - 1, ordem.join(' > '));

// filtro por visita não muda os fatos
await page.selectOption('#replay-visita', { index: 2 });
const visiveis = await page.$$eval('.linha-replay > li', (els) => els.length);
await page.click('.linha-replay > li >> nth=0 >> button');
const filtrado = await contexto(page);
ok('filtro da visita 2 mostra só os registros dela, mas o contexto usa tudo até o ponto', visiveis < total && filtrado.includes('Visita 1') && filtrado.includes(PEND) && filtrado.includes('Responsável nessa etapa Rafael'));
await page.selectOption('#replay-visita', '');

// teclado
await page.click('[aria-label="Primeiro registro"]');
await page.focus('.ri.ativo button');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowDown');
ok('setas na lista avançam e o foco acompanha', (await posicao(page)) === 3 && await page.evaluate(() => document.activeElement?.closest('.ri')?.classList.contains('ativo')));
await page.focus('#replay-posicao');
await page.keyboard.press('End');
ok('controle de posição responde ao teclado', (await posicao(page)) === total);

// reprodução, pausa, velocidade, fim
await page.click('[aria-label="Primeiro registro"]');
await page.selectOption('#replay-cadencia', '2');
await page.click('.btn-tocar');
await espere(3000);
const andou = await posicao(page);
ok('reproduzir em 2× avança registro a registro', andou >= 3 && andou <= 4, `posição ${andou}`);
await page.click('[aria-label="Registro anterior"]');
const parado = await posicao(page);
await espere(2000);
ok('navegar manualmente pausa a reprodução', (await posicao(page)) === parado && (await page.getAttribute('.btn-tocar', 'aria-pressed')) === 'false');
await page.click('.btn-tocar');
await espere(1500);
await page.click('.btn-tocar');
const pausado = await posicao(page);
await espere(2000);
ok('pausar interrompe a passagem', (await posicao(page)) === pausado);
await page.click('[aria-label="Último registro"]');
await page.click('[aria-label="Registro anterior"]');
await page.click('.btn-tocar');
await espere(2500);
ok('ao chegar ao fim, a reprodução para e oferece recomeçar', (await posicao(page)) === total && (await page.getAttribute('.btn-tocar', 'aria-pressed')) === 'false' &&
  (await texto(page, '.btn-tocar')).includes('Reproduzir do início'));

// imagem pausa e mantém a posição
await clicarItem(page, 'Intervenção');
await page.click('.btn-tocar');
await page.click('.painel-contexto .miniatura');
await page.waitForSelector('dialog[open] .visualizador img');
const naImagem = await posicao(page);
await espere(1500);
ok('abrir imagem pausa a reprodução e mantém a posição', (await posicao(page)) === naImagem && (await page.getAttribute('.btn-tocar', 'aria-pressed')) === 'false');
await page.keyboard.press('Escape');
ok('consulta, reprodução e filtros não alteraram os dados salvos', (await salvoBruto(page)) === antesConsulta);

// sair da página durante a reprodução
await page.click('[aria-label="Primeiro registro"]');
await page.click('.btn-tocar');
await page.click('text=Voltar para o registro da visita');
await page.waitForSelector('.atendimento');
await espere(2000);
ok('sair durante a reprodução volta à origem e não deixa timer agindo', page.url().includes('#/atendimento/') && errosConsole.length === 0);

// ================================================================ reincidência
await page.click('nav >> text=Operação');                   // registrar ocorrência fica na Operação (apoio)
await page.click('header >> text=Registrar ocorrência');
await page.selectOption('dialog[open] select[name=buildingId]', { label: 'Edifício Aurora' });
await page.selectOption('dialog[open] select[name=equipmentId]', { label: 'AUR-02 · Elevador social 2' });
await page.selectOption('dialog[open] select[name=category]', 'Porta');
await page.fill('dialog[open] input[name=summary]', 'Porta volta a não fechar no térreo');
await page.fill('dialog[open] textarea[name=description]', 'Portaria informou de novo que a porta do AUR-02 não fecha no térreo e o elevador não parte.');
await page.check('dialog[open] input[name=peopleTrappedReported][value="Não"]');
await page.check('dialog[open] input[name=priority][value="Alta"]');
await page.click('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
await page.waitForSelector('.bloco-reincidencia');
d = await dadosSalvos(page);
const novaId = d.occurrences.at(-1).id;
const codigoNova = d.occurrences.at(-1).code;
await page.click('.bloco-reincidencia >> text=Vincular a uma ocorrência anterior…');
await page.waitForSelector('dialog[open] .lista-candidatas');
const candidatas = await page.$$eval('dialog[open] .candidata .codigo', (els) => els.map((e) => e.textContent));
ok('candidatas: só do AUR-02 e já resolvidas antes da nova', candidatas.length === 3 && candidatas.includes('OC-2026-0007') && !candidatas.includes(codigoNova), candidatas.join(', '));
await page.click('dialog[open] .candidata:has-text("OC-2026-0007")');
await page.waitForSelector('dialog[open] .tabela-comparacao');
ok('revisão lado a lado dos dois registros', (await texto(page, 'dialog[open] .tabela-comparacao')).includes(codigoNova) && (await texto(page, 'dialog[open] .tabela-comparacao')).includes('Restabelecido na verificação'));
await page.click('dialog[open] button[type=submit]');
ok('sem justificativa e confirmação, não grava', (await texto(page, 'dialog[open]')).includes('Explique, com base nos registros') && (await dadosSalvos(page)).recurrenceLinks.length === 1);
const JUST = 'Mesmo sintoma relatado (porta não fecha no térreo) depois da resolução anterior; causa não verificada.';
await page.fill('dialog[open] textarea[name=justificativa]', JUST);
await page.check('dialog[open] input[name=revisei]');
await foto(page, '22-confirmar-reincidencia');
await page.dblclick('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
d = await dadosSalvos(page);
const vinc = d.recurrenceLinks.filter((l) => l.laterOccurrenceId === novaId);
ok('vínculo confirmado uma única vez, com autoria, data e justificativa', vinc.length === 1 && vinc[0].reason === JUST && vinc[0].confirmedBy && vinc[0].confirmedAt);
ok('evento de vínculo nas duas ocorrências', [novaId, OC].every((id) => d.events.some((e) => e.occurrenceId === id && e.type === 'Vínculo de reincidência')));
ok('a ocorrência anterior não foi reaberta nem alterada', d.occurrences.find((o) => o.id === OC).status === 'Resolvida' && d.visits.filter((v) => v.occurrenceId === OC).length === 2);
ok('detalhe mostra o antecedente e a justificativa', (await texto(page, '.bloco-reincidencia')).includes('Retorno de OC-2026-0007') && (await texto(page, '.bloco-reincidencia')).includes(JUST));

await page.click('.bloco-reincidencia >> text=Comparar os dois registros');
await page.waitForSelector('.tabela-comparacao');
const comp = await texto(page, '.comparacao');
ok('comparação: rótulos claros, ativa em andamento, ausência não vira zero', comp.includes('Tempo de abertura até resolução') && comp.includes('Em andamento (ainda não resolvida)') &&
  comp.includes('Nenhuma visita registrada') && comp.includes('1 espera registrada') && !/nota|ranking/i.test(comp.replace('Não há nota, ranking', '')));
await foto(page, '23-comparacao', { fullPage: true });
await page.click(`text=Voltar para ${codigoNova} na Operação`);
await page.waitForSelector('.bloco-reincidencia');

// substituir e invalidar preservando a história
await page.click('.bloco-reincidencia >> text=Substituir antecedente…');
await page.waitForSelector('dialog[open] .lista-candidatas');
ok('na substituição, o antecedente atual não aparece como candidata', !(await page.$$eval('dialog[open] .candidata .codigo', (els) => els.map((e) => e.textContent))).includes('OC-2026-0007'));
await page.click('dialog[open] .candidata:has-text("OC-2026-0003")');
await page.fill('dialog[open] textarea[name=justificativa]', 'Sintoma mais parecido com o da reabertura de porta registrada antes; causa não verificada.');
await page.fill('dialog[open] input[name=motivo]', 'Antecedente escolhido por engano na primeira revisão.');
await page.check('dialog[open] input[name=revisei]');
await page.click('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
d = await dadosSalvos(page);
const doNovo = d.recurrenceLinks.filter((l) => l.laterOccurrenceId === novaId);
ok('substituição: o anterior invalidado com motivo e o novo ativo', doNovo.length === 2 && doNovo.some((l) => l.status === 'Invalidado' && l.invalidationReason && l.confirmedAt === vinc[0].confirmedAt) &&
  doNovo.some((l) => l.status === 'Ativo' && l.earlierOccurrenceId === 'oc-aur02-retorno' && l.replacesLinkId === vinc[0].id));
await page.reload();
await page.waitForSelector('.item-fila');
await page.fill('#busca', codigoNova);
await page.click(`.item-fila:has-text("${codigoNova}")`);
await page.waitForSelector('.bloco-reincidencia .vinculo-cartao');
const reinc = await texto(page, '.bloco-reincidencia');
ok('depois de recarregar: antecedente novo e o invalidado no histórico', reinc.includes('Retorno de OC-2026-0003') && reinc.includes('Vínculos invalidados (1)'));
await foto(page, '24-detalhe-reincidencia');

// histórico do equipamento
await page.click('nav >> text=Equipamentos');
await page.click('.grupo-predio .item-fila:has-text("AUR-02")');
await page.waitForSelector('.historico-equipamento');
const hist = await texto(page, '.historico-equipamento');
ok('histórico do equipamento: cronológico, classificado e com vínculos legíveis', hist.indexOf('OC-2026-0002') < hist.indexOf('OC-2026-0007') &&
  hist.includes('Ocorrência ativa') && hist.includes('com resultado observado registrado') && hist.includes('Reincidência confirmada') && hist.includes('invalidado'));
await foto(page, '25-historico-equipamento');
await page.click(`.hist-item:has-text("OC-2026-0007") >> text=Abrir REPLAY`);
await page.waitForSelector('.linha-replay');
const tiposOC = await page.$$eval('.linha-replay > li .ri-tipo', (els) => els.map((e) => e.textContent.trim()));
const iVinc = tiposOC.indexOf('Vínculo de reincidência');
await page.click(`.linha-replay > li >> nth=${iVinc - 1} >> button`);
ok('no REPLAY do caso antigo, o vínculo não é conhecido antes da confirmação', (await contexto(page)).includes('Nenhum vínculo confirmado até este ponto'));
await page.click(`.linha-replay > li >> nth=${iVinc} >> button`);
ok('na confirmação ele aparece ativo', (await contexto(page)).includes(`Ativo Registrada como antecedente de ${codigoNova}`));
await page.click('[aria-label="Último registro"]');
ok('depois da invalidação aparece invalidado, sem sumir', (await contexto(page)).includes('Invalidado') && (await contexto(page)).includes('Antecedente escolhido por engano'));
ok('voltar do REPLAY aberto pelo histórico retorna a Equipamentos', (await texto(page, '.btn-voltar')).includes('Voltar para o histórico de equipamentos'));

// legado
await page.goto(`${url}#/replay/oc-legado-hor01`);
await page.waitForSelector('.linha-replay');
await page.click('[aria-label="Último registro"]');
const leg = await texto(page, '.replay');
ok('legado: marcos derivados identificados e histórico parcial avisado', leg.includes('Histórico parcial') && leg.includes('marco derivado') && (await page.$$('.ri.derivado')).length >= 2);
ok('legado: responsável e intervenção explicitamente não documentados', leg.includes('Responsável não documentado') && leg.includes('Intervenção não informada no registro'));
await foto(page, '26-replay-legado', { fullPage: true });
d = await dadosSalvos(page);
ok('legado: nenhum evento inventado foi salvo', d.events.filter((e) => e.occurrenceId === 'oc-legado-hor01').length === 2);

// sem candidata
await page.goto(`${url}#/operacao`);
await page.waitForSelector('.item-fila');
await page.fill('#busca', 'ruído');
await page.click('.item-fila:has-text("Ruído metálico")');
await page.click('.bloco-reincidencia >> text=Vincular a uma ocorrência anterior…');
await page.waitForSelector('dialog[open] .contexto-vazio');
ok('sem candidata: explica o motivo sem falhar', (await texto(page, 'dialog[open]')).includes('Não há outras ocorrências registradas para este equipamento'));
await page.keyboard.press('Escape');
await ctx.close();

// ================================================================ ocorrência com um único registro
{
  const { ctx: c, page: p } = await nova({ width: 1280, height: 800 });
  // o AUR-02 atual já tem abertura e encaminhamento; um caso novo, registrado na Operação, tem só a abertura
  await p.click('header >> text=Registrar ocorrência');
  await p.selectOption('dialog[open] select[name=buildingId]', { label: 'Edifício Aurora' });
  await p.selectOption('dialog[open] select[name=equipmentId]', { label: 'AUR-01 · Elevador social 1' });
  await p.selectOption('dialog[open] select[name=category]', 'Parada');
  await p.fill('dialog[open] input[name=summary]', 'Elevador parado no 3º andar');
  await p.fill('dialog[open] textarea[name=description]', 'Portaria informou que o AUR-01 parou no 3º andar com a porta fechada.');
  await p.check('dialog[open] input[name=peopleTrappedReported][value="Não"]');
  await p.check('dialog[open] input[name=priority][value="Normal"]');
  await p.click('dialog[open] button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('dialog[open]'));
  const unico = (await dadosSalvos(p)).occurrences.at(-1).id;
  await p.goto(`${url}#/replay/${unico}`);
  await p.waitForSelector('.linha-replay');
  ok('um único registro: controles desativados sem erro', (await p.$$('.linha-replay > li')).length === 1 && await p.isDisabled('.btn-tocar') &&
    await p.isDisabled('#replay-posicao') && await p.isDisabled('[aria-label="Próximo registro"]'));
  await p.goto(`${url}#/replay/nao-existe`);
  await p.waitForSelector('.estado-vazio');
  ok('REPLAY de ocorrência inexistente explica e oferece voltar', (await texto(p, '.estado-vazio')).includes('Ocorrência não encontrada'));
  await c.close();
}

// ================================================================ celular
{
  const { ctx: c, page: p } = await nova({ width: 390, height: 844 });
  await p.goto(`${url}#/replay/oc-aur02-anterior`);
  await p.waitForSelector('.linha-replay');
  const largura = await p.evaluate(() => document.documentElement.scrollWidth);
  ok('celular: REPLAY sem rolagem horizontal', largura <= 390, `${largura}px`);
  await p.click('[aria-label="Próximo registro"]');
  ok('celular: controles funcionam', (await posicao(p)) === 2);
  await foto(p, '27-celular-replay');
  await p.goto(`${url}#/comparar/oc-aur02-anterior/oc-aur02-retorno`);
  await p.waitForSelector('.tabela-comparacao');
  const larguraComp = await p.evaluate(() => document.documentElement.scrollWidth);
  ok('celular: comparação legível sem rolagem horizontal', larguraComp <= 390, `${larguraComp}px`);
  await foto(p, '28-celular-comparacao');
  await p.goto(`${url}#/equipamentos`);
  await p.click('.grupo-predio .item-fila:has-text("AUR-02")');
  await p.waitForSelector('.historico-equipamento');
  ok('celular: tocar no equipamento abre o histórico, com volta clara', await p.isVisible('.historico-equipamento') && await p.isVisible('text=Voltar para os equipamentos'));
  await foto(p, '29-celular-historico');
  await c.close();
}

ok('console sem erros nos fluxos', errosConsole.length === 0, errosConsole.slice(0, 3).join(' | '));
await navegador.close();
const falhas = resultados.filter((r) => !r.ok).length;
console.log(`\n${resultados.length - falhas}/${resultados.length} verificações OK`);
process.exit(falhas ? 1 : 0);
