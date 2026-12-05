import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { resetSessions } from "../../../lib/auth";
import { resetLoginAttempts } from "../../../lib/rate-limit";
import { DELETE, GET, POST } from "./route";

const originalCode = process.env.FINANCEIRO_ACCESS_CODE;
const originalEnv = process.env.NODE_ENV;

beforeEach(async () => {
  process.env.FINANCEIRO_ACCESS_CODE = "codigo-de-teste";
  process.env.NODE_ENV = "development";
  await resetLoginAttempts();
  resetSessions();
});

afterEach(async () => {
  if (originalCode === undefined) delete process.env.FINANCEIRO_ACCESS_CODE;
  else process.env.FINANCEIRO_ACCESS_CODE = originalCode;
  process.env.NODE_ENV = originalEnv;
  await resetLoginAttempts();
  resetSessions();
});

describe("POST /api/login — partição de equivalência", () => {
  it("código certo devolve cookie", async () => {
    const res = await POST(
      new Request("http://local/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: "codigo-de-teste" }),
      }),
    );
    assert.equal(res.status, 200);
    assert.match(res.headers.get("set-cookie") ?? "", /financeiro_ok=/);
  });

  it("código com espaço nas pontas ainda entra", async () => {
    const res = await POST(
      new Request("http://local/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: "  codigo-de-teste  " }),
      }),
    );
    assert.equal(res.status, 200);
  });

  it("vazio, curto e errado saem 401", async () => {
    for (const code of ["", "x", "casa-errada"]) {
      const res = await POST(
        new Request("http://local/api/login", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.9" },
          body: JSON.stringify({ code }),
        }),
      );
      assert.equal(res.status, 401, `esperado 401 para "${code}"`);
    }
  });
});

describe("POST /api/login — valor-limite de tentativas", () => {
  it("a 5ª falha bloqueia só o IP que errou", async () => {
    for (let i = 1; i <= 4; i += 1) {
      const res = await POST(
        new Request("http://local/api/login", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-vercel-forwarded-for": "203.0.113.10",
            "x-real-ip": "198.51.100.1",
            "x-forwarded-for": "198.51.100.8",
          },
          body: JSON.stringify({ code: "errado" }),
        }),
      );
      assert.equal(res.status, 401, `falha ${i} deveria ser 401`);
    }
    const locked = await POST(
      new Request("http://local/api/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-vercel-forwarded-for": "203.0.113.10",
          "x-real-ip": "203.0.113.77",
          "x-forwarded-for": "203.0.113.77",
        },
        body: JSON.stringify({ code: "errado" }),
      }),
    );
    assert.equal(locked.status, 429);
    const other = await POST(
      new Request("http://local/api/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-vercel-forwarded-for": "203.0.113.99",
          "x-real-ip": "203.0.113.10",
          "x-forwarded-for": "203.0.113.10",
        },
        body: JSON.stringify({ code: "codigo-de-teste" }),
      }),
    );
    assert.equal(other.status, 200);
  });

  it("trocar x-real-ip não abre outro limite", async () => {
    for (let i = 1; i <= 5; i += 1) {
      const res = await POST(
        new Request("http://local/api/login", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-real-ip": `198.51.100.${i}`,
            "x-forwarded-for": `198.51.100.${i}`,
          },
          body: JSON.stringify({ code: "errado" }),
        }),
      );
      assert.equal(res.status, i < 5 ? 401 : 429, `falha ${i}`);
    }
    const still = await POST(
      new Request("http://local/api/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "198.51.100.99",
          "x-forwarded-for": "198.51.100.99",
        },
        body: JSON.stringify({ code: "codigo-de-teste" }),
      }),
    );
    assert.equal(still.status, 429);
  });
});

describe("GET e DELETE /api/login — transição de estado", () => {
  it("sai e a sessão deixa de valer", async () => {
    const login = await POST(
      new Request("http://local/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: "codigo-de-teste" }),
      }),
    );
    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
    const inside = await GET(new Request("http://local/api/login", { headers: { cookie } }));
    assert.equal((await inside.json()).ok, true);

    const out = await DELETE(new Request("http://local/api/login", { method: "DELETE", headers: { cookie } }));
    assert.equal(out.status, 200);
    assert.match(out.headers.get("set-cookie") ?? "", /Max-Age=0/);

    const reused = await GET(new Request("http://local/api/login", { headers: { cookie } }));
    assert.equal((await reused.json()).ok, false);

    const after = await GET(new Request("http://local/api/login"));
    const body = await after.json();
    assert.equal(body.ok, false);
    assert.equal(body.needsCode, true);
  });
});
