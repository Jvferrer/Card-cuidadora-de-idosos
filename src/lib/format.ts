import { BRAND, copyrightNotice } from "./brand";

export type Status = "pago" | "em_aberto" | "pendente" | "atrasado";
export type Grupo = "mensalidade" | "extra" | "novo";

export type Lancamento = {
  id: string;
  nome: string;
  valorCentavos: number;
  status: Status;
  grupo: Grupo;
  vencimento: string | null;
  lote: string;
  loteTitulo: string;
  loteValorCentavos: number | null;
  ordem: number;
};

export type Caixinha = {
  saldoCentavos: number;
  negativoCentavos: number;
};

export type Resumo = {
  previstoCentavos: number;
  recebidoCentavos: number;
  pendenteCentavos: number;
  aReceberCentavos: number;
  atrasoCentavos: number;
};

const STATUS_LABEL: Record<Status, string> = {
  pago: "PAGO",
  em_aberto: "EM ABERTO",
  pendente: "PENDENTE",
  atrasado: "EM ATRASO",
};

const STATUS_MARK: Record<Status, string> = {
  pago: "✅",
  em_aberto: "🟡",
  pendente: "⏳",
  atrasado: "🔴",
};

const MONTHS_PT = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

export function brl(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function parseReais(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.round(value * 100);
  }
  if (typeof value !== "string") return null;
  if (value.trim().startsWith("-")) return null;
  const trimmed = value.trim().replace(/[^\d.,]/g, "");
  if (!trimmed) return null;
  const parsed = trimmed.includes(",")
    ? Number(trimmed.replace(/\./g, "").replace(",", "."))
    : /^\d+[.,]\d{1,2}$/.test(trimmed)
      ? Number(trimmed)
      : Number(trimmed.replace(/\./g, ""));
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1_000_000) return null;
  return Math.round(parsed * 100);
}

export function parseIsoDate(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string") return null;
  const iso = value.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso ? null : iso;
}

export function parseGrupo(value: unknown): Grupo | null {
  return value === "mensalidade" || value === "extra" || value === "novo" ? value : null;
}

export function computeResumo(lancamentos: Lancamento[]): Resumo {
  let previstoCentavos = 0;
  let recebidoCentavos = 0;
  let pendenteCentavos = 0;
  let atrasoCentavos = 0;

  for (const item of lancamentos) {
    previstoCentavos += item.valorCentavos;
    if (item.status === "pago") {
      recebidoCentavos += item.valorCentavos;
    } else if (item.status === "atrasado") {
      atrasoCentavos += item.valorCentavos;
      pendenteCentavos += item.valorCentavos;
    } else {
      pendenteCentavos += item.valorCentavos;
    }
  }

  return {
    previstoCentavos,
    recebidoCentavos,
    pendenteCentavos,
    aReceberCentavos: pendenteCentavos,
    atrasoCentavos,
  };
}

function formatDayMonth(isoDate: string): string {
  const [, month, day] = isoDate.split("-");
  return `${day}/${month}`;
}

function lineFor(item: Lancamento): string {
  const note = item.loteTitulo && !item.lote ? ` · ${item.loteTitulo}` : "";
  return `${STATUS_MARK[item.status]} ${item.nome}${note} — ${brl(item.valorCentavos)} — ${STATUS_LABEL[item.status]}`;
}

export function headingMensalidade(due: string, competencia: string): string {
  if (!due || due === "sem-vencimento") return "Sem vencimento";
  if (isPendenciaAnterior(due, competencia)) return `Pendência anterior ${formatVencimento(due)}`;
  return `Mensalidade ${formatVencimento(due)}`;
}

export function formatCompetencia(competencia: string, casing: "lower" | "upper" = "lower"): string {
  const [year, month] = competencia.split("-");
  const name = MONTHS_PT[Number(month) - 1] ?? month;
  const label = casing === "upper" ? name.toUpperCase() : name;
  return `${label}/${year}`;
}

export function isPendenciaAnterior(isoDate: string | null, competencia: string): boolean {
  return Boolean(isoDate && isoDate.slice(0, 7) < competencia);
}

export function nextCompetencia(competencia: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(competencia);
  if (!match) return competencia;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]), 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function moveDueToCompetencia(isoDate: string | null, competencia: string): string | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const day = Number(isoDate.slice(8, 10));
  const [year, month] = competencia.split("-").map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${competencia}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

export function planNextMonth(
  items: Lancamento[],
  from: string,
  to: string,
): { keep: Lancamento[]; create: LancamentoInputPlan[] } {
  const keep = items
    .filter((item) => item.status !== "pago")
    .map((item) => ({
      ...item,
      status:
        item.vencimento && item.vencimento.slice(0, 7) <= from ? ("atrasado" as const) : item.status,
    }));
  const seen = new Set<string>();
  const create: LancamentoInputPlan[] = [];
  for (const item of items.filter((row) => row.grupo === "mensalidade")) {
    const key = item.nome.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    create.push({
      nome: item.nome,
      valorCentavos: item.valorCentavos,
      grupo: "mensalidade",
      vencimento: moveDueToCompetencia(item.vencimento, to) ?? `${to}-10`,
      loteTitulo: item.loteTitulo,
    });
  }
  return { keep, create };
}

export type LancamentoInputPlan = {
  nome: string;
  valorCentavos: number;
  grupo: Grupo;
  vencimento: string | null;
  loteTitulo: string;
};

export function formatWhatsApp(
  competencia: string,
  lancamentos: Lancamento[],
  resumo: Resumo,
  caixinha: Caixinha,
): string {
  const monthLabel = formatCompetencia(competencia, "upper");
  const divider = "━━━━━━━━━━━━━━━";
  const lines: string[] = [
    BRAND.name,
    `💰 COBRANÇAS DE CLIENTES – ${monthLabel}`,
    "",
    divider,
    "",
  ];

  const mensalidades = lancamentos.filter((item) => item.grupo === "mensalidade");
  const byDue = new Map<string, Lancamento[]>();
  for (const item of mensalidades) {
    const key = item.vencimento ?? "";
    const list = byDue.get(key) ?? [];
    list.push(item);
    byDue.set(key, list);
  }
  for (const [due, items] of byDue) {
    if (due) {
      lines.push(
        isPendenciaAnterior(due, competencia)
          ? `📅 PENDÊNCIA ANTERIOR – ${formatDayMonth(due)}`
          : `📅 VENCIMENTO ${formatDayMonth(due)}`,
        "",
      );
    }
    for (const item of items) lines.push(lineFor(item));
    lines.push("");
  }

  const extras = lancamentos.filter((item) => item.grupo === "extra");
  if (extras.length > 0) {
    lines.push(divider, "", "🧾 SERVIÇOS EXTRAS", "");
    const seenLotes = new Set<string>();
    for (const item of extras) {
      if (item.lote) {
        if (seenLotes.has(item.lote)) continue;
        seenLotes.add(item.lote);
        const parts = extras.filter((extra) => extra.lote === item.lote);
        const titulo = item.loteTitulo || item.nome;
        const loteValor = parts.reduce((sum, part) => sum + part.valorCentavos, 0);
        lines.push(`📌 ${titulo} — ${brl(loteValor)}`, "");
        for (const part of parts) lines.push(lineFor(part));
        lines.push("");
      } else {
        lines.push(lineFor(item), "");
      }
    }
  }

  const novos = lancamentos.filter((item) => item.grupo === "novo");
  if (novos.length > 0) {
    lines.push(divider, "", "👥 CLIENTES NOVOS", "");
    for (const item of novos) lines.push(lineFor(item));
    lines.push("");
  }

  lines.push(
    divider,
    "",
    `📊 RESUMO DAS COBRANÇAS – ${monthLabel}`,
    "",
    `💰 Total previsto: ${brl(resumo.previstoCentavos)}`,
    `✅ Total recebido: ${brl(resumo.recebidoCentavos)}`,
    `⏳ Total pendente: ${brl(resumo.pendenteCentavos)}`,
    `💵 Total a receber: ${brl(resumo.aReceberCentavos)}`,
    `🚨 Total em atraso: ${brl(resumo.atrasoCentavos)}`,
    "",
    divider,
    "",
    "💰 CAIXINHA / COFRINHO",
    "",
    `🏦 Saldo atual: ${brl(caixinha.saldoCentavos)}`,
    `📉 Saldo negativo atual: ${brl(caixinha.negativoCentavos)}`,
    "",
    divider,
    "",
    "📈 FECHAMENTO GERAL",
    "",
    `💰 Total previsto: ${brl(resumo.previstoCentavos)}`,
    `✅ Total recebido: ${brl(resumo.recebidoCentavos)}`,
    `⏳ Total pendente: ${brl(resumo.pendenteCentavos)}`,
    `💵 Total a receber: ${brl(resumo.aReceberCentavos)}`,
    `🏦 Saldo da caixinha: ${brl(caixinha.saldoCentavos)}`,
    `📉 Saldo negativo atual: ${brl(caixinha.negativoCentavos)}`,
    "",
    copyrightNotice(),
  );

  return lines.join("\n");
}

export function statusLabel(status: Status): string {
  return STATUS_LABEL[status];
}

export function formatVencimento(isoDate: string | null): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return "";
  return formatDayMonth(isoDate);
}
