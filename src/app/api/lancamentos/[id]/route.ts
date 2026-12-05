import { isAuthorized, unauthorized } from "@/lib/auth";
import { deleteLancamento, parseStatus, updateLancamento } from "@/lib/financeiro";
import { parseGrupo, parseIsoDate, parseReais } from "@/lib/format";

const ID_PATTERN = /^[a-z0-9-]{1,64}$/;

function parseNome(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const nome = value.trim().replace(/\s+/g, " ");
  return nome.length >= 2 && nome.length <= 80 ? nome : null;
}

function parseNota(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") return "";
  return value.trim().slice(0, 120);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!(await isAuthorized(request))) return unauthorized();
  const { id } = await context.params;
  if (!ID_PATTERN.test(id)) {
    return Response.json({ error: "id inválido" }, { status: 400 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "dados inválidos" }, { status: 400 });

  const status = body.status === undefined ? undefined : parseStatus(body.status);
  if (body.status !== undefined && !status) {
    return Response.json({ error: "status inválido" }, { status: 400 });
  }
  const nome = body.nome === undefined ? undefined : parseNome(body.nome);
  if (body.nome !== undefined && !nome) {
    return Response.json({ error: "nome inválido" }, { status: 400 });
  }
  const valorCentavos = body.valor === undefined ? undefined : parseReais(body.valor);
  if (body.valor !== undefined && (valorCentavos == null || valorCentavos <= 0)) {
    return Response.json({ error: "valor inválido" }, { status: 400 });
  }
  const grupo = body.grupo === undefined ? undefined : parseGrupo(body.grupo);
  if (body.grupo !== undefined && !grupo) {
    return Response.json({ error: "tipo inválido" }, { status: 400 });
  }
  const vencimento =
    body.vencimento === undefined ? undefined : parseIsoDate(body.vencimento);

  const lancamento = await updateLancamento(id, {
    status: status ?? undefined,
    nome: nome ?? undefined,
    valorCentavos: valorCentavos ?? undefined,
    grupo: grupo ?? undefined,
    vencimento,
    loteTitulo: parseNota(body.nota),
  });
  if (!lancamento) return Response.json({ error: "não encontrado" }, { status: 404 });
  return Response.json(lancamento, { headers: { "cache-control": "private, no-store" } });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!(await isAuthorized(request))) return unauthorized();
  const { id } = await context.params;
  if (!ID_PATTERN.test(id)) {
    return Response.json({ error: "id inválido" }, { status: 400 });
  }
  const ok = await deleteLancamento(id);
  if (!ok) return Response.json({ error: "não encontrado" }, { status: 404 });
  return new Response(null, { status: 204, headers: { "cache-control": "private, no-store" } });
}
