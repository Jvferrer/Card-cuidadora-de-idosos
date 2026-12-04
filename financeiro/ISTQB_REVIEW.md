# Revisão ISTQB — Finance Bivisoni

Revisão alinhada ao ISTQB CTFL (syllabus 4.0): processo de teste, técnicas caixa-preta, níveis e critérios de saída.

## 1. Base de teste

- Objetivo: controlar cobranças e recebimentos mensais de clientes.
- Competência inicial: dezembro/2026.
- Totais esperados: previsto R$ 2.870,00; recebido R$ 100,00; a receber R$ 2.770,00; atraso R$ 70,00; caixinha R$ 3.390,12.
- Marca: Finance Bivisoni, logo dos dois pugs.

## 2. Análise de risco (baseada em impacto)

| Risco | Impacto | Mitigação testada |
| --- | --- | --- |
| Total do mês errado | Alto | Partição de equivalência em `computeResumo` |
| Atraso da Cinthya sumir do atraso | Alto | Status `atrasado` soma pendente + atraso |
| Deploy sem código de acesso | Alto | Produção fecha APIs com 401 |
| Pagamento marcado no cliente errado | Alto | Clique em um `Recebi` não altera o vizinho |
| Caixinha com valor inválido | Médio | API rejeita saldo inválido |
| Layout quebrado no celular | Médio | Abas em uma linha a 390px |

## 3. Técnicas aplicadas

- Partição de equivalência: status `pago`, `em_aberto`, `pendente`, `atrasado`.
- Análise de valor-limite: R$ 0,00; R$ 3.390,12; vencimento 25/11 vs 01/12 vs 31/12.
- Tabela de decisão: produção sem código → 401; `next dev` sem código → 200.
- Teste de transição de estado: em aberto → recebido → em aberto.
- Teste exploratório na UI (desktop e mobile).

## 4. Níveis de teste

1. Componente: `src/lib/format.test.ts` (9 testes).
2. Integração: `GET /api/estado` e `PATCH` de cobrança/caixinha.
3. Sistema: fluxo no navegador (entrar, listar, receber, copiar, editar).
4. Aceitação: totais de dezembro e texto do WhatsApp com a marca.

## 5. Execução

| Suite | Resultado |
| --- | --- |
| `npx tsx --test src/lib/format.test.ts` | 9/9 passou |
| `npx tsc --noEmit` | passou |
| `GET /api/estado` | 200, competência 2026-12, previsto 287000 |
| UI desktop/mobile | evidência no navegador |

## 6. Critérios de saída

- Sem defeito crítico aberto no fluxo de cobrança.
- Totais de dezembro conferidos.
- Marca e logo visíveis na tela principal.
- Produção não abre sem código de acesso.

Defeitos encontrados na execução e corrigidos:

- Grupo de extras na aba Cobranças saía como `VENCE UNDEFINED/VENCIMENTO`. Corrigido para `Serviços extras`.

Defeitos conhecidos, não bloqueantes: o indicador de `next dev` aparece no canto em ambiente local; o repositório GitHub é público, então o `seed.json` não deve ser a fonte de dados de um deploy aberto.
