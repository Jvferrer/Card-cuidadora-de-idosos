import { isAuthorized, unauthorized } from "@/lib/auth";
import { updateCaixinha } from "@/lib/financeiro";
import { parseReais } from "@/lib/format";

export async function PATCH(request: Request) {
  if (!(await isAuthorized(request))) return unauthorized();
  const body = (await request.json().catch(() => null)) as {
    saldo?: unknown;
    negativo?: unknown;
  } | null;
  if (!body) return Response.json({ error: "dados inválidos" }, { status: 400 });

  const saldoCentavos = body.saldo === undefined ? undefined : parseReais(body.saldo);
  const negativoCentavos = body.negativo === undefined ? undefined : parseReais(body.negativo);
  if (body.saldo !== undefined && saldoCentavos == null) {
    return Response.json({ error: "saldo inválido" }, { status: 400 });
  }
  if (body.negativo !== undefined && negativoCentavos == null) {
    return Response.json({ error: "negativo inválido" }, { status: 400 });
  }

  const caixinha = await updateCaixinha({
    saldoCentavos: saldoCentavos ?? undefined,
    negativoCentavos: negativoCentavos ?? undefined,
  });
  return Response.json(caixinha, { headers: { "cache-control": "private, no-store" } });
}
