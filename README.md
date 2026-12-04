# Finance Bivisoni

Painel de cobranças e recebimentos mensais de clientes. Marca quem pagou, o que está em atraso, extras, caixinha e copia o resumo para o WhatsApp.

Este repositório contém só este app.

© 2026 João Vitor Ferrer. Todos os direitos reservados.

```bash
npm install
npm run dev
```

Em produção o painel só abre com `FINANCEIRO_ACCESS_CODE`. Sem o código, as APIs respondem 401. No `next dev` local, o acesso continua aberto para conferir os números.

No Fechamento, **Abrir próximo mês** cria as mensalidades novas e mantém o que ficou em aberto como atraso. A caixinha permanece.
