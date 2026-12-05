import { isAuthorized, unauthorized } from "@/lib/auth";
import { createLancamento, parseStatus } from "@/lib/financeiro";
import { parseGrupo, parseIsoDate, parseReais } from "@/lib/format";

function parseNome(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const nome = value.trim().replace(/\s+/g, " ");
  return nome.length >= 2 && nome.length <= 80 ? nome : null;
}

function parseNota(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, 120);
}

export async function POST(request: Request) {
  if (!(await isAuthorized(request))) return unauthorized();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "dados inválidos" }, { status: 400 });

  const nome = parseNome(body.nome);
  const valorCentavos = parseReais(body.valor);
  const grupo = parseGrupo(body.grupo) ?? "mensalidade";
  const status = parseStatus(body.status) ?? "em_aberto";
  const vencimento = parseIsoDate(body.vencimento);
  if (!nome) return Response.json({ error: "nome inválido" }, { status: 400 });
  if (valorCentavos == null || valorCentavos <= 0) {
    return Response.json({ error: "valor inválido" }, { status: 400 });
  }

  const lancamento = await createLancamento({
    nome,
    valorCentavos,
    status,
    grupo,
    vencimento,
    loteTitulo: parseNota(body.nota),
  });
  return Response.json(lancamento, {
    status: 201,
    headers: { "cache-control": "private, no-store" },
  });
}
