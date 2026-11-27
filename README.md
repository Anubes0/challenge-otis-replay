# REPLAY — Challenge OTIS

Aplicativo para quem atende ocorrências em elevadores. Ao receber um chamado, o técnico vê o que já aconteceu naquele equipamento (o que foi relatado, o que foi feito, o resultado e o que veio depois), pode reconstruir um atendimento anterior ou compará-lo com o caso atual e, ao final, registra o próprio trabalho, que passa a apoiar o próximo atendimento.

**Site:** https://anubes0.github.io/challenge-otis-replay/

> Demonstração: os dados são fictícios e ficam salvos só no navegador (`localStorage`). Não há backend, login nem API.

## O que o app faz

| Área | Para quê |
|---|---|
| **Meus atendimentos** (entrada) | Fila do técnico, o caso atual e os atendimentos anteriores do mesmo equipamento |
| **Atendimento** | Iniciar e concluir visitas, registrar observações e intervenções (com imagem opcional), esperas e pendências, e resolver a ocorrência |
| **REPLAY** | Reconstrução de uma ocorrência registro a registro, mostrando só o que estava documentado em cada ponto |
| **Comparação e reincidência** | Duas ocorrências do mesmo equipamento lado a lado; vínculo de reincidência sempre com justificativa |
| **Histórico de equipamentos** | Ocorrências de cada elevador em ordem cronológica |
| **Operação** (apoio) | Registrar ocorrências, buscar e filtrar a fila e encaminhar técnicos |
| **Gestão** (apoio) | Indicadores para a liderança: em aberto, emergências, sem responsável, pendências, tempos e carga por técnico |

## Como testar

1. Abra o site: a entrada é a visão do técnico Rafael.
2. Abra o caso **OC-2026-0007** e consulte os atendimentos anteriores do AUR-02 e o REPLAY de um deles.
3. Use **Iniciar visita**, registre observações e conclua a visita com resultado.
4. Em **Operação**, registre uma ocorrência e encaminhe um técnico; em **Gestão**, veja os indicadores mudarem.

Para recomeçar, use **Restaurar exemplos** na barra lateral.

## Como executar

Requer Node 20 ou superior.

```bash
npm install
npm run dev        # http://localhost:5181
npm test           # testes das regras e do serviço
npm run build      # gera dist/
```

## Tecnologias

React 19, Vite e Bootstrap 5 (somente o CSS). Sem biblioteca de gráficos ou de animação: as telas usam componentes próprios.

## Organização

```
src/
  paginas/      uma tela por área
  componentes/  peças reutilizadas pelas telas
  regras/       regras de negócio em funções puras (sem React nem armazenamento)
  servicos/     único acesso a dados (hoje localStorage)
  dados/        exemplos fictícios
tests/          testes das regras e do serviço
docs/           capturas e roteiros da verificação de ponta a ponta
```

As telas só chamam `src/servicos/replayService.js`. Para ligar uma API, basta trocar essa implementação, mantendo os nomes das funções.

## Regras de produto

- A prioridade é informada por quem registra; não há triagem nem diagnóstico automático.
- Dado ausente aparece como ausente ("Não informado", "Não calculável"), nunca como zero.
- Reincidência é uma decisão humana registrada com justificativa; o app nunca cria o vínculo sozinho.
- Concluir uma visita não resolve a ocorrência: a resolução é uma ação separada, com confirmação.
- Registros corrigidos mantêm o original e o motivo da correção.
- Os indicadores de gestão descrevem o que foi registrado; não há ranking nem nota de técnicos.

## Limites

- Sem backend, autenticação ou permissões: a autoria é declarada, não comprova identidade.
- Dados locais ao navegador: outra pessoa ou outro navegador não vê as alterações.
- Imagens de evidência: JPEG, PNG ou WebP, até 1 MB cada e 2 MB no total.
- Não verificados: leitor de tela real, Firefox e Safari.

## Verificação

`npm test` roda 89 testes. Os roteiros de ponta a ponta (Playwright, instalado à parte) estão em `docs/verificacao/` e as capturas em `docs/evidencias/`. O deploy no GitHub Pages roda os testes antes de publicar (`.github/workflows/deploy.yml`).
