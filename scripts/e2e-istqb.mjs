import assert from "node:assert/strict";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3020";
const code = process.env.FINANCEIRO_ACCESS_CODE ?? "";

if (!code) {
  console.error("FINANCEIRO_ACCESS_CODE é obrigatório para o E2E.");
  process.exit(1);
}

function cookieFrom(res) {
  const raw = res.headers.getSetCookie?.() ?? [];
  if (raw.length) return raw.map((part) => part.split(";")[0]).join("; ");
  const single = res.headers.get("set-cookie");
  return single ? single.split(";")[0] : "";
}

async function json(path, init = {}) {
  const res = await fetch(`${base}${path}`, init);
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { res, body };
}

const results = [];

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error: error instanceof Error ? error.message : String(error) });
    console.error(`FAIL  ${name}: ${error instanceof Error ? error.message : error}`);
  }
}

await check("EP: GET /api/estado sem cookie → 401", async () => {
  const { res, body } = await json("/api/estado");
  assert.equal(res.status, 401);
  assert.equal(body.error, "unauthorized");
});

await check("EP: mutações sem cookie → 401", async () => {
  for (const [path, method] of [
    ["/api/lancamentos", "POST"],
    ["/api/lancamentos/carina-10", "PATCH"],
    ["/api/lancamentos/carina-10", "DELETE"],
    ["/api/caixinha", "PATCH"],
  ]) {
    const { res } = await json(path, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nome: "X", valor: "10,00", saldo: "1,00" }),
    });
    assert.equal(res.status, 401, `${method} ${path}`);
  }
});

await check("EP: código vazio e errado → 401", async () => {
  for (const attempt of ["", "codigo-errado"]) {
    const { res } = await json("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.20" },
      body: JSON.stringify({ code: attempt }),
    });
    assert.equal(res.status, 401, `código "${attempt}"`);
  }
});

let session = "";

await check("EP: código certo → cookie e estado do mês", async () => {
  const login = await json("/api/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
  });
  assert.equal(login.res.status, 200);
  session = cookieFrom(login.res);
  assert.match(session, /financeiro_ok=/);
  const { res, body } = await json("/api/estado", { headers: { cookie: session } });
  assert.equal(res.status, 200);
  assert.match(body.competencia, /^\d{4}-\d{2}$/);
  assert.equal(typeof body.resumo.previstoCentavos, "number");
  assert.ok(Array.isArray(body.lancamentos));
  if (body.competencia === "2026-12") {
    assert.equal(body.resumo.previstoCentavos, 287000);
    assert.ok(
      body.lancamentos.some((item) => item.nome.includes("Cinthya") && item.status === "atrasado"),
    );
  }
});

await check("ciclo de vida: lançar, atualizar e excluir cobrança", async () => {
  const created = await json("/api/lancamentos", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: session },
    body: JSON.stringify({
      nome: "ISTQB E2E",
      valor: "12,34",
      grupo: "extra",
      status: "em_aberto",
      nota: "teste ponta a ponta",
    }),
  });
  assert.equal(created.res.status, 201);
  const id = created.body.id;
  assert.ok(id);
  const paid = await json(`/api/lancamentos/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: session },
    body: JSON.stringify({ status: "pago" }),
  });
  assert.equal(paid.res.status, 200);
  assert.equal(paid.body.status, "pago");
  const removed = await json(`/api/lancamentos/${id}`, {
    method: "DELETE",
    headers: { cookie: session },
  });
  assert.equal(removed.res.status, 204);
});

await check("transição: Sair manda cookie vazio e sem cookie o app fecha", async () => {
  const out = await json("/api/login", { method: "DELETE", headers: { cookie: session } });
  assert.equal(out.res.status, 200);
  assert.match(out.res.headers.get("set-cookie") ?? "", /Max-Age=0/);
  const { res } = await json("/api/estado");
  assert.equal(res.status, 401);
  const status = await json("/api/login");
  assert.equal(status.body.ok, false);
  assert.equal(status.body.needsCode, true);
});

const failed = results.filter((item) => !item.ok);
console.log(`\n${results.length - failed.length}/${results.length} casos ISTQB E2E passaram.`);
if (failed.length) process.exit(1);
