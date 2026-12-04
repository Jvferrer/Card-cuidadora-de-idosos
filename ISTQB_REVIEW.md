# Revisão ISTQB — Finance Bivisoni

Revisão alinhada ao ISTQB CTFL (syllabus 4.0): processo de teste, técnicas caixa-preta, níveis e critérios de saída.

## 1. Base de teste

- Objetivo: controlar cobranças e recebimentos mensais de clientes, com entrada e saída por código de acesso compartilhado.
- Competência inicial: dezembro/2026.
- Totais esperados: previsto R$ 2.870,00; recebido R$ 100,00; a receber R$ 2.770,00; atraso R$ 70,00; caixinha R$ 3.390,12.
- Marca: Finance Bivisoni, logo dos dois pugs.

## 2. Análise de risco

| Risco | Impacto | Mitigação testada |
| --- | --- | --- |
| Total do mês errado | Alto | Partição de equivalência em `computeResumo` |
| Atraso da Cinthya sumir do atraso | Alto | Status `atrasado` soma pendente + atraso |
| Deploy sem código de acesso | Alto | Produção fecha APIs com 401 |
| Código errado ou vazio entra | Alto | Login 401; cookie de outro código recusado |
| Força bruta no login | Alto | 5 falhas bloqueiam com 429 |
| Sessão continua depois de Sair | Alto | Logout zera cookie; GET volta `ok: false` |
| Pagamento no cliente errado | Alto | Um `Recebi` não altera o vizinho |
| Caixinha com valor inválido | Médio | API rejeita saldo inválido |

## 3. Técnicas aplicadas

- Partição de equivalência: status; código certo / errado / vazio; tipo mensalidade vs extra.
- Análise de valor-limite: R$ 0,00; 4 falhas de login vs 5ª; vencimento 25/11 vs 01/12.
- Tabela de decisão: produção sem código → 401; `next dev` sem código → 200; código certo + cookie → 200.
- Teste de transição de estado: deslogado → entrar → Recebi / Lançar → Sair → tela de código; APIs 401.
- Teste exploratório na UI (desktop e mobile).

## 4. Níveis de teste

1. Componente: `format.test.ts`, `auth.test.ts`.
2. Integração: `login.test.ts` (POST/GET/DELETE) e APIs de cobrança.
3. Sistema: fluxo no navegador com código ligado (entrar, usar, sair, recusar código errado).
4. Aceitação: totais de dezembro, WhatsApp, login compartilhado.

## 5. Critérios de saída

- Sem defeito crítico no login, logout ou cobrança.
- Código errado nunca lista clientes.
- Sair exige o código de novo.
- Totais de dezembro conferidos.

## 6. Evidência desta rodada

- Componente/integração: `npm test` — 27 casos, 0 falha.
- Sistema HTTP (`npm run test:e2e` com código ligado): 6/6 — 401 sem cookie, código vazio/errado, código certo + totais de dezembro, CRUD de cobrança, Sair.
- Sistema UI (navegador, ISTQB E2E): Entrar bloqueia a lista; código errado mostra erro; código certo abre o painel (R$ 2.770,00 / 2.870,00 / 100,00 / 70,00 / caixinha 3.390,12); Lançar/excluir cobrança de teste; Sair volta à tela de código; recarregar permanece deslogado; o mesmo código entra de novo.

Defeitos encontrados e corrigidos nesta linha: extras como “vence undefined”; formulário Lançar sem empilhar campos; extras com data saindo da seção Serviços extras; campo do código de acesso sem o mesmo estilo dos outros inputs.
