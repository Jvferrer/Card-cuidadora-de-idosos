import { sql } from "./db";
import {
  type Caixinha,
  type Grupo,
  type Lancamento,
  type Resumo,
  type Status,
  computeResumo,
  formatWhatsApp,
  nextCompetencia,
  planNextMonth,
} from "./format";

const LANCAMENTO_SELECT = `id, nome, valor_centavos, status, grupo, vencimento, lote, lote_titulo, lote_valor_centavos, ordem`;

const STATUSES: Status[] = ["pago", "em_aberto", "pendente", "atrasado"];
const seedData: SeedFile = {
  competencia: "2026-12",
  caixinha: { saldoCentavos: 0, negativoCentavos: 0 },
  lancamentos: [],
};

type SeedLancamento = {
  id: string;
  nome: string;
  valorCentavos: number;
  status: Status;
  grupo: Grupo;
  vencimento?: string;
  lote?: string;
  loteTitulo?: string;
  loteValorCentavos?: number;
  ordem: number;
};

type SeedFile = {
  competencia: string;
  caixinha: { saldoCentavos: number; negativoCentavos: number };
  lancamentos: SeedLancamento[];
};

function mapRow(row: {
  id: string;
  nome: string;
  valor_centavos: number | string;
  status: string;
  grupo: string;
  vencimento: string | Date | null;
  lote: string;
  lote_titulo: string;
  lote_valor_centavos: number | string | null;
  ordem: number | string;
}): Lancamento {
  const vencimento =
    row.vencimento == null
      ? null
      : typeof row.vencimento === "string"
        ? row.vencimento.slice(0, 10)
        : row.vencimento.toISOString().slice(0, 10);
  return {
    id: row.id,
    nome: row.nome,
    valorCentavos: Number(row.valor_centavos),
    status: row.status as Status,
    grupo: row.grupo as Grupo,
    vencimento,
    lote: row.lote ?? "",
    loteTitulo: row.lote_titulo ?? "",
    loteValorCentavos: row.lote_valor_centavos == null ? null : Number(row.lote_valor_centavos),
    ordem: Number(row.ordem),
  };
}

export async function getCompetencia(): Promise<string> {
  const [row] = await sql<{ value: string }>(`select value from settings where key = 'competencia'`);
  return row?.value || seedData.competencia;
}

export async function ensureSeeded(): Promise<void> {
  const data = seedData;
  const [current] = await sql<{ value: string }>(
    `select value from settings where key = 'competencia'`,
  );
  if (current?.value) {
    const caixa = await sql<{ c: string }>("select count(*)::text as c from caixinha");
    if (Number(caixa[0]?.c ?? 0) === 0) {
      await sql(
        `insert into caixinha (id, saldo_centavos, negativo_centavos) values ('atual', $1, $2)`,
        [data.caixinha.saldoCentavos, data.caixinha.negativoCentavos],
      );
    }
    return;
  }

  await sql(`delete from lancamentos`);
  await sql(`delete from caixinha`);
  for (const item of data.lancamentos) {
    await sql(
      `insert into lancamentos (
         id, nome, valor_centavos, status, grupo, vencimento, lote, lote_titulo, lote_valor_centavos, ordem
       ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       on conflict (id) do nothing`,
      [
        item.id,
        item.nome,
        item.valorCentavos,
        item.status,
        item.grupo,
        item.vencimento ?? null,
        item.lote ?? "",
        item.loteTitulo ?? "",
        item.loteValorCentavos ?? null,
        item.ordem,
      ],
    );
  }
  await sql(
    `insert into caixinha (id, saldo_centavos, negativo_centavos) values ('atual', $1, $2)`,
    [data.caixinha.saldoCentavos, data.caixinha.negativoCentavos],
  );
  await sql(`insert into settings (key, value) values ('competencia', $1)`, [data.competencia]);
}

export async function listLancamentos(): Promise<Lancamento[]> {
  await ensureSeeded();
  const rows = await sql<{
    id: string;
    nome: string;
    valor_centavos: number | string;
    status: string;
    grupo: string;
    vencimento: string | Date | null;
    lote: string;
    lote_titulo: string;
    lote_valor_centavos: number | string | null;
    ordem: number | string;
  }>(
    `select id, nome, valor_centavos, status, grupo, vencimento, lote, lote_titulo, lote_valor_centavos, ordem
     from lancamentos
     order by ordem, id`,
  );
  return rows.map(mapRow);
}

export async function getCaixinha(): Promise<Caixinha> {
  await ensureSeeded();
  const [row] = await sql<{ saldo_centavos: number | string; negativo_centavos: number | string }>(
    `select saldo_centavos, negativo_centavos from caixinha where id = 'atual'`,
  );
  return {
    saldoCentavos: Number(row?.saldo_centavos ?? 0),
    negativoCentavos: Number(row?.negativo_centavos ?? 0),
  };
}

export async function getEstado(): Promise<{
  competencia: string;
  lancamentos: Lancamento[];
  caixinha: Caixinha;
  resumo: Resumo;
  whatsapp: string;
}> {
  const lancamentos = await listLancamentos();
  const caixinha = await getCaixinha();
  const competencia = await getCompetencia();
  const resumo = computeResumo(lancamentos);
  return {
    competencia,
    lancamentos,
    caixinha,
    resumo,
    whatsapp: formatWhatsApp(competencia, lancamentos, resumo, caixinha),
  };
}

export function parseStatus(value: unknown): Status | null {
  return typeof value === "string" && STATUSES.includes(value as Status) ? (value as Status) : null;
}

export type LancamentoInput = {
  nome: string;
  valorCentavos: number;
  status: Status;
  grupo: Grupo;
  vencimento: string | null;
  loteTitulo: string;
};

export function slugId(nome: string): string {
  const base =
    nome
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "cobranca";
  return `${base}-${Date.now().toString(36)}`.slice(0, 64);
}

export async function updateStatus(id: string, status: Status): Promise<Lancamento | null> {
  return updateLancamento(id, { status });
}

export async function createLancamento(input: LancamentoInput): Promise<Lancamento> {
  await ensureSeeded();
  const [next] = await sql<{ n: number | string }>(
    `select coalesce(max(ordem), 0) + 1 as n from lancamentos`,
  );
  const id = slugId(input.nome);
  const rows = await sql<{
    id: string;
    nome: string;
    valor_centavos: number | string;
    status: string;
    grupo: string;
    vencimento: string | Date | null;
    lote: string;
    lote_titulo: string;
    lote_valor_centavos: number | string | null;
    ordem: number | string;
  }>(
    `insert into lancamentos (
       id, nome, valor_centavos, status, grupo, vencimento, lote, lote_titulo, lote_valor_centavos, ordem
     ) values ($1, $2, $3, $4, $5, $6, '', $7, null, $8)
     returning ${LANCAMENTO_SELECT}`,
    [
      id,
      input.nome,
      input.valorCentavos,
      input.status,
      input.grupo,
      input.vencimento,
      input.loteTitulo,
      Number(next?.n ?? 1),
    ],
  );
  return mapRow(rows[0]);
}

export async function updateLancamento(
  id: string,
  patch: Partial<LancamentoInput>,
): Promise<Lancamento | null> {
  await ensureSeeded();
  const rows = await sql<{
    id: string;
    nome: string;
    valor_centavos: number | string;
    status: string;
    grupo: string;
    vencimento: string | Date | null;
    lote: string;
    lote_titulo: string;
    lote_valor_centavos: number | string | null;
    ordem: number | string;
  }>(
    `update lancamentos
     set nome = coalesce($2, nome),
         valor_centavos = coalesce($3, valor_centavos),
         status = coalesce($4, status),
         grupo = coalesce($5, grupo),
         vencimento = case when $6 = 1 then $7 else vencimento end,
         lote_titulo = coalesce($8, lote_titulo),
         updated_at = now()
     where id = $1
     returning ${LANCAMENTO_SELECT}`,
    [
      id,
      patch.nome ?? null,
      patch.valorCentavos ?? null,
      patch.status ?? null,
      patch.grupo ?? null,
      patch.vencimento === undefined ? 0 : 1,
      patch.vencimento ?? null,
      patch.loteTitulo ?? null,
    ],
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function deleteLancamento(id: string): Promise<boolean> {
  await ensureSeeded();
  const rows = await sql<{ id: string }>(`delete from lancamentos where id = $1 returning id`, [id]);
  return Boolean(rows[0]);
}

export async function updateCaixinha(patch: {
  saldoCentavos?: number;
  negativoCentavos?: number;
}): Promise<Caixinha> {
  await ensureSeeded();
  const [row] = await sql<{ saldo_centavos: number | string; negativo_centavos: number | string }>(
    `update caixinha
     set saldo_centavos = coalesce($1, saldo_centavos),
         negativo_centavos = coalesce($2, negativo_centavos),
         updated_at = now()
     where id = 'atual'
     returning saldo_centavos, negativo_centavos`,
    [patch.saldoCentavos ?? null, patch.negativoCentavos ?? null],
  );
  return {
    saldoCentavos: Number(row.saldo_centavos),
    negativoCentavos: Number(row.negativo_centavos),
  };
}

export async function avancarMes(): Promise<string> {
  await ensureSeeded();
  const from = await getCompetencia();
  const to = nextCompetencia(from);
  const items = await listLancamentos();
  const { keep, create } = planNextMonth(items, from, to);

  await sql(`delete from lancamentos`);
  let ordem = 1;
  for (const item of keep) {
    await sql(
      `insert into lancamentos (
         id, nome, valor_centavos, status, grupo, vencimento, lote, lote_titulo, lote_valor_centavos, ordem
       ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        item.id,
        item.nome,
        item.valorCentavos,
        item.status,
        item.grupo,
        item.vencimento,
        item.lote,
        item.loteTitulo,
        item.loteValorCentavos,
        ordem,
      ],
    );
    ordem += 1;
  }
  for (const item of create) {
    await sql(
      `insert into lancamentos (
         id, nome, valor_centavos, status, grupo, vencimento, lote, lote_titulo, lote_valor_centavos, ordem
       ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        slugId(item.nome),
        item.nome,
        item.valorCentavos,
        "em_aberto",
        item.grupo,
        item.vencimento,
        "",
        item.loteTitulo,
        null,
        ordem,
      ],
    );
    ordem += 1;
  }
  await sql(
    `insert into settings (key, value) values ('competencia', $1)
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [to],
  );
  return to;
}
