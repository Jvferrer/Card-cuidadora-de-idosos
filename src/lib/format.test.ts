import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copyrightNotice } from "./brand";
import {
  type Lancamento,
  brl,
  computeResumo,
  formatCompetencia,
  formatVencimento,
  formatWhatsApp,
  headingMensalidade,
  isPendenciaAnterior,
  moveDueToCompetencia,
  nextCompetencia,
  parseIsoDate,
  parseReais,
  planNextMonth,
} from "./format";

function item(partial: Partial<Lancamento> & Pick<Lancamento, "id" | "nome" | "valorCentavos" | "status">): Lancamento {
  return {
    grupo: "mensalidade",
    vencimento: "2026-12-10",
    lote: "",
    loteTitulo: "",
    loteValorCentavos: null,
    ordem: 1,
    ...partial,
  };
}

describe("computeResumo — partição de equivalência de status", () => {
  it("pago entra só em recebido", () => {
    const resumo = computeResumo([item({ id: "a", nome: "Gi", valorCentavos: 10000, status: "pago" })]);
    assert.equal(resumo.previstoCentavos, 10000);
    assert.equal(resumo.recebidoCentavos, 10000);
    assert.equal(resumo.pendenteCentavos, 0);
    assert.equal(resumo.atrasoCentavos, 0);
  });

  it("em_aberto e pendente entram em a receber, sem atraso", () => {
    const resumo = computeResumo([
      item({ id: "a", nome: "Carina", valorCentavos: 20000, status: "em_aberto" }),
      item({ id: "b", nome: "Gi", valorCentavos: 10000, status: "pendente" }),
    ]);
    assert.equal(resumo.pendenteCentavos, 30000);
    assert.equal(resumo.aReceberCentavos, 30000);
    assert.equal(resumo.atrasoCentavos, 0);
    assert.equal(resumo.recebidoCentavos, 0);
  });

  it("atrasado soma em pendente e em atraso", () => {
    const resumo = computeResumo([
      item({ id: "c", nome: "Cinthya", valorCentavos: 7000, status: "atrasado" }),
    ]);
    assert.equal(resumo.pendenteCentavos, 7000);
    assert.equal(resumo.atrasoCentavos, 7000);
    assert.equal(resumo.recebidoCentavos, 0);
  });

  it("fechamento de dezembro: 2870 previsto, 100 recebido, 70 atraso", () => {
    const resumo = computeResumo([
      item({ id: "1", nome: "Carina", valorCentavos: 20000, status: "em_aberto" }),
      item({ id: "2", nome: "Rafael", valorCentavos: 30000, status: "em_aberto" }),
      item({ id: "3", nome: "Juliano", valorCentavos: 25000, status: "em_aberto" }),
      item({ id: "4", nome: "Augusto", valorCentavos: 25000, status: "em_aberto" }),
      item({ id: "5", nome: "Joao", valorCentavos: 30000, status: "em_aberto" }),
      item({ id: "6", nome: "Oziel", valorCentavos: 10000, status: "em_aberto" }),
      item({ id: "7", nome: "Patrick", valorCentavos: 25000, status: "em_aberto" }),
      item({ id: "8", nome: "JF", valorCentavos: 50000, status: "em_aberto" }),
      item({ id: "9", nome: "Rafael V", valorCentavos: 10000, status: "em_aberto" }),
      item({ id: "10", nome: "Cinthya", valorCentavos: 7000, status: "atrasado" }),
      item({ id: "11", nome: "Guilherme", valorCentavos: 30000, status: "em_aberto" }),
      item({ id: "12", nome: "Gi paga", valorCentavos: 10000, status: "pago", grupo: "extra" }),
      item({ id: "13", nome: "Gi pendente", valorCentavos: 10000, status: "pendente", grupo: "extra" }),
      item({ id: "14", nome: "Ronaldo", valorCentavos: 5000, status: "em_aberto", grupo: "extra" }),
    ]);
    assert.equal(resumo.previstoCentavos, 287000);
    assert.equal(resumo.recebidoCentavos, 10000);
    assert.equal(resumo.pendenteCentavos, 277000);
    assert.equal(resumo.atrasoCentavos, 7000);
  });
});

describe("datas e valores — análise de valor-limite", () => {
  it("vencimento no mês anterior é pendência", () => {
    assert.equal(isPendenciaAnterior("2026-11-25", "2026-12"), true);
    assert.equal(isPendenciaAnterior("2026-12-01", "2026-12"), false);
    assert.equal(isPendenciaAnterior("2026-12-31", "2026-12"), false);
    assert.equal(isPendenciaAnterior(null, "2026-12"), false);
  });

  it("zero centavos formata R$ 0,00", () => {
    assert.match(brl(0), /R\$\s*0,00/);
  });

  it("caixinha 339012 vira R$ 3.390,12", () => {
    assert.match(brl(339012), /3\.390,12/);
  });

  it("parseReais aceita 70 e 70,00", () => {
    assert.equal(parseReais("70"), 7000);
    assert.equal(parseReais("70,00"), 7000);
    assert.equal(parseReais("0"), 0);
    assert.equal(parseReais("-1"), null);
  });

  it("parseIsoDate rejeita data inválida", () => {
    assert.equal(parseIsoDate("2026-12-10"), "2026-12-10");
    assert.equal(parseIsoDate("2026-02-31"), null);
    assert.equal(parseIsoDate(""), null);
  });
});

describe("texto de cobrança", () => {
  it("traz a marca Finance Bivisoni e atraso da Cinthya", () => {
    const lancamentos = [
      item({
        id: "cinthya-mei",
        nome: "Cinthya (MEI)",
        valorCentavos: 7000,
        status: "atrasado",
        vencimento: "2026-11-25",
      }),
    ];
    const resumo = computeResumo(lancamentos);
    const text = formatWhatsApp("2026-12", lancamentos, resumo, {
      saldoCentavos: 339012,
      negativoCentavos: 0,
    });
    assert.match(text, /Finance Bivisoni/);
    assert.match(text, /COBRANÇAS DE CLIENTES – DEZEMBRO\/2026/);
    assert.match(text, /PENDÊNCIA ANTERIOR/);
    assert.match(text, /EM ATRASO/);
    assert.match(text, new RegExp(copyrightNotice().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  });

  it("competência dezembro sai em minúsculas no painel", () => {
    assert.equal(formatCompetencia("2026-12"), "dezembro/2026");
    assert.equal(formatCompetencia("2026-12", "upper"), "DEZEMBRO/2026");
  });

  it("próximo mês leva atraso e recria mensalidade paga", () => {
    assert.equal(nextCompetencia("2026-12"), "2027-01");
    assert.equal(moveDueToCompetencia("2026-12-10", "2027-01"), "2027-01-10");
    const plan = planNextMonth(
      [
        item({
          id: "carina",
          nome: "Carina",
          valorCentavos: 20000,
          status: "pago",
          vencimento: "2026-12-10",
        }),
        item({
          id: "cinthya",
          nome: "Cinthya (MEI)",
          valorCentavos: 7000,
          status: "atrasado",
          vencimento: "2026-11-25",
        }),
        item({
          id: "gi",
          nome: "Gi",
          valorCentavos: 10000,
          status: "pago",
          grupo: "extra",
        }),
      ],
      "2026-12",
      "2027-01",
    );
    assert.equal(plan.keep.length, 1);
    assert.equal(plan.keep[0]?.nome, "Cinthya (MEI)");
    assert.equal(plan.keep[0]?.status, "atrasado");
    assert.equal(plan.create.length, 2);
    assert.ok(plan.create.some((row) => row.nome === "Carina" && row.vencimento === "2027-01-10"));
    assert.ok(plan.create.some((row) => row.nome === "Cinthya (MEI)" && row.vencimento === "2027-01-25"));
  });

  it("cliente sem vencimento não vira undefined/vencimento", () => {
    assert.equal(headingMensalidade("sem-vencimento", "2026-12"), "Sem vencimento");
    assert.equal(headingMensalidade("", "2026-12"), "Sem vencimento");
    assert.equal(formatVencimento("sem-vencimento"), "");
    assert.equal(headingMensalidade("2026-12-10", "2026-12"), "Mensalidade 10/12");
  });

  it("observação de extra avulso entra no WhatsApp e o lote soma as parcelas", () => {
    const lancamentos = [
      item({
        id: "gi-1",
        nome: "Gi",
        valorCentavos: 12000,
        status: "pendente",
        grupo: "extra",
        lote: "gi-mei",
        loteTitulo: "MEI Gi",
        loteValorCentavos: 20000,
      }),
      item({
        id: "gi-2",
        nome: "Gi",
        valorCentavos: 10000,
        status: "pago",
        grupo: "extra",
        lote: "gi-mei",
        loteTitulo: "MEI Gi",
        loteValorCentavos: 20000,
      }),
      item({
        id: "avulso",
        nome: "Ronaldo",
        valorCentavos: 5000,
        status: "em_aberto",
        grupo: "extra",
        loteTitulo: "regularização",
      }),
    ];
    const text = formatWhatsApp("2026-12", lancamentos, computeResumo(lancamentos), {
      saldoCentavos: 0,
      negativoCentavos: 0,
    });
    assert.match(text, /MEI Gi — R\$\s*220,00/);
    assert.match(text, /Ronaldo · regularização/);
  });
});
