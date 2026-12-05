import { isAuthorized, unauthorized } from "@/lib/auth";
import { avancarMes, getEstado } from "@/lib/financeiro";

export async function POST(request: Request) {
  if (!(await isAuthorized(request))) return unauthorized();
  await avancarMes();
  const estado = await getEstado();
  return Response.json(estado, { headers: { "cache-control": "private, no-store" } });
}
