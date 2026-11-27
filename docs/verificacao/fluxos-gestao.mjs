// Verificação de ponta a ponta do painel de gestão (bloco 04). Roteiro de revisão, não é dependência do app.
// Requer Playwright instalado à parte: npm install playwright@1.64.1 em outra pasta,
// com o app rodando (npm run dev). Uso: node fluxos-gestao.mjs http://localhost:5181/ ./capturas
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const [url = 'http://localhost:5181/', pasta = './capturas'] = process.argv.slice(2);
mkdirSync(pasta, { recursive: true });
let falhas = 0;
const ok = (nome, cond, detalhe = '') => { if (!cond) falhas++; console.log(`${cond ? 'OK  ' : 'FALHA'} ${nome}${detalhe ? ` — ${detalhe}` : ''}`); };
const navegador = await chromium.launch(process.env.CHROME_EXE ? { executablePath: process.env.CHROME_EXE } : {});
const erros = [];
const ctx = await navegador.newContext({ viewport: { width: 1366, height: 800 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
const page = await ctx.newPage();
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) erros.push(m.text()); });
page.on('pageerror', (e) => erros.push(String(e)));
const valor = (rotulo) => page.locator('.gestao-indicador', { hasText: rotulo }).locator('.gestao-indicador-valor').innerText();

await page.goto(url + '#/gestao');
await page.waitForSelector('.gestao-indicadores');
ok('abre pelo endereço #/gestao, com o item de menu ativo em "Apoio"',
  (await page.locator('h1').innerText()) === 'Gestão' && (await page.locator('.nav-area.ativa').innerText()).includes('Gestão'));
ok('resumo dos exemplos: 4 em aberto, 1 emergência, 0 sem responsável, 3 resolvidas, 1 reincidência',
  (await valor('Em aberto')) === '4' && (await valor('Emergências ativas')) === '1' && (await valor('Sem responsável')) === '0'
  && (await valor('Resolvidas')) === '3' && (await valor('Reincidências confirmadas')) === '1');
ok('exibe pessoas retidas relatadas no destaque de emergência', (await page.locator('.gestao-indicador', { hasText: 'Emergências ativas' }).innerText()).includes('1 com pessoas retidas'));
const itens = await page.locator('.gestao-item').allInnerTexts();
ok('atenção agora: emergência primeiro, depois alta mais antiga', itens.length === 4 && itens[0].includes('OC-2026-0006') && itens[1].includes('OC-2026-0005'));
ok('motivos são fatos do registro', itens[0].includes('Pessoas retidas relatadas') && itens[0].includes('Mal-estar relatado'));
const tempos = await page.locator('.gestao-tempos').innerText();
ok('tempos mostram a base de cálculo (n de total)', tempos.includes('média de 3 de 3 resolvidas') && tempos.includes('média de 6 de 7 ocorrências'));
ok('carga por técnico em ordem alfabética, com linha "Sem responsável"',
  (await page.locator('.tabela-gestao').first().locator('tbody th').allInnerTexts()).join('|') === 'Bruno|Camila|Luiza|Rafael|Sem responsável');
ok('cartão de resultados fica oculto enquanto nenhuma visita tem resultado estruturado', (await page.locator('#gestao-resultado').count()) === 0);
ok('equipamentos sem ocorrências ficam numa linha-resumo, não em linhas vazias',
  (await page.locator('.tabela-gestao').nth(1).locator('tbody tr').count()) === 4 && (await page.locator('.gestao').innerText()).includes('2 equipamentos sem ocorrências'));
await page.screenshot({ path: `${pasta}/gestao-desktop.png`, fullPage: true });

// "Ver histórico" leva ao equipamento e o Voltar retorna à Gestão
await page.getByRole('button', { name: /Ver histórico de AUR-02/ }).click();
ok('Ver histórico abre o histórico de equipamentos com "Voltar para a Gestão"',
  (await page.locator('h1').innerText()) === 'Histórico de equipamentos' && (await page.getByRole('button', { name: 'Voltar para a Gestão' }).count()) === 1);
await page.getByRole('button', { name: 'Voltar para a Gestão' }).click();
ok('Voltar retorna à Gestão', (await page.locator('h1').innerText()) === 'Gestão');

// Abrir uma ocorrência da lista: de Rafael vai ao caso dele; de outro técnico, à Operação
await page.locator('.gestao-item', { hasText: 'OC-2026-0007' }).click();
ok('ocorrência do técnico da visão abre em Meus atendimentos', (await page.locator('h1').innerText()) === 'Meus atendimentos' && page.url().includes('meus-atendimentos/'));
await page.goto(url + '#/gestao');
await page.locator('.gestao-item', { hasText: 'OC-2026-0006' }).click();
ok('ocorrência de outro técnico abre na Operação', (await page.locator('h1').innerText()) === 'Operação');

// O painel acompanha o que é registrado, sem recarregar a página
await page.getByRole('button', { name: /Registrar ocorrência/ }).first().click();
const dialogo = page.locator('dialog[open]');
await page.selectOption('dialog[open] select[name=buildingId]', { label: 'Centro Empresarial Alameda' });
await page.selectOption('dialog[open] select[name=equipmentId]', { label: 'ALA-02 · Elevador de serviço' });
await page.selectOption('dialog[open] select[name=category]', 'Energia');
await page.fill('dialog[open] input[name=summary]', 'Cabine sem luz interna');
await page.fill('dialog[open] textarea[name=description]', 'Luz da cabine apagada desde a manhã, sem passageiros.');
await page.check('dialog[open] input[name=peopleTrappedReported][value="Não"]');
await page.check('dialog[open] input[name=unwellReported][value="Não"]');
await page.check('dialog[open] input[name=priority][value="Normal"]');
await dialogo.locator('button[type=submit]').click();
await page.waitForSelector('dialog[open]', { state: 'detached' });
await page.getByRole('link', { name: /Gestão/ }).click();
await page.waitForSelector('.gestao-indicadores');
ok('nova ocorrência sem responsável aparece no resumo', (await valor('Em aberto')) === '5' && (await valor('Sem responsável')) === '1');
ok('e entra em "atenção agora" com o fato "Sem responsável"', (await page.locator('.gestao-item', { hasText: 'Sem responsável' }).count()) >= 1);

// Celular: sem rolagem horizontal e tabelas empilhadas
await page.setViewportSize({ width: 390, height: 844 });
await page.reload();
await page.waitForSelector('.gestao-indicadores');
ok('celular: sem rolagem horizontal', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
ok('celular: cabeçalho da tabela some e cada célula traz o rótulo', (await page.locator('.tabela-gestao thead').first().isHidden()) && (await page.locator('.tabela-gestao td[data-rotulo]').count()) > 0);
await page.screenshot({ path: `${pasta}/gestao-celular.png`, fullPage: true });

ok('sem erros nem avisos no console', erros.length === 0, erros.join(' | '));
await navegador.close();
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTodas as verificações passaram');
process.exit(falhas ? 1 : 0);
