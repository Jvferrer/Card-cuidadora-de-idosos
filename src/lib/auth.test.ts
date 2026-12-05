import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { afterEach, describe, it } from "node:test";
import {
  accessCode,
  codesEqual,
  isAuthorized,
  isOpenAccess,
  issueLoginCookie,
  loginCookie,
  logoutCookie,
  resetSessions,
  revokeRequestSession,
} from "./auth";
import {
  LOGIN_MAX_FAILS,
  isLoginBlocked,
  registerLoginFailure,
  registerLoginSuccess,
  resetLoginAttempts,
} from "./rate-limit";

const originalCode = process.env.FINANCEIRO_ACCESS_CODE;
const originalEnv = process.env.NODE_ENV;

afterEach(async () => {
  if (originalCode === undefined) delete process.env.FINANCEIRO_ACCESS_CODE;
  else process.env.FINANCEIRO_ACCESS_CODE = originalCode;
  process.env.NODE_ENV = originalEnv;
  await resetLoginAttempts();
  resetSessions();
});

function cookieHeader(setCookie: string): string {
  return setCookie.split(";")[0];
}

describe("tabela de decisão — acesso", () => {
  it("dev sem código fica aberto", async () => {
    delete process.env.FINANCEIRO_ACCESS_CODE;
    process.env.NODE_ENV = "development";
    assert.equal(accessCode(), "");
    assert.equal(isOpenAccess(), true);
    assert.equal(await isAuthorized(new Request("http://local/api/estado")), true);
  });

  it("produção sem código fecha", async () => {
    delete process.env.FINANCEIRO_ACCESS_CODE;
    process.env.NODE_ENV = "production";
    assert.equal(isOpenAccess(), false);
    assert.equal(await isAuthorized(new Request("http://local/api/estado")), false);
  });

  it("com código, sem cookie, recusa", async () => {
    process.env.FINANCEIRO_ACCESS_CODE = "segredo-bivisoni";
    assert.equal(isOpenAccess(), false);
    assert.equal(await isAuthorized(new Request("http://local/api/estado")), false);
  });

  it("com código e sessão emitida, aceita", async () => {
    process.env.FINANCEIRO_ACCESS_CODE = "segredo-bivisoni";
    const cookie = cookieHeader(loginCookie());
    const request = new Request("http://local/api/estado", { headers: { cookie } });
    assert.equal(await isAuthorized(request), true);
  });

  it("cookie inventado ou HMAC do código não abre", async () => {
    process.env.FINANCEIRO_ACCESS_CODE = "segredo-bivisoni";
    const forged = createHmac("sha256", "segredo-bivisoni").update("finance-bivisoni-session").digest("hex");
    const hmacRequest = new Request("http://local/api/estado", {
      headers: { cookie: `financeiro_ok=${forged}` },
    });
    const fakeRequest = new Request("http://local/api/estado", {
      headers: { cookie: `financeiro_ok=${"ab".repeat(32)}` },
    });
    assert.equal(await isAuthorized(hmacRequest), false);
    assert.equal(await isAuthorized(fakeRequest), false);
  });
});

describe("sessão — transição entrar/sair", () => {
  it("duas sessões convivem; sair de uma não derruba a outra", async () => {
    process.env.FINANCEIRO_ACCESS_CODE = "segredo-bivisoni";
    const first = cookieHeader(loginCookie());
    const second = cookieHeader(loginCookie());
    const a = new Request("http://local/api/estado", { headers: { cookie: first } });
    const b = new Request("http://local/api/estado", { headers: { cookie: second } });
    assert.equal(await isAuthorized(a), true);
    assert.equal(await isAuthorized(b), true);
    await revokeRequestSession(a);
    assert.equal(await isAuthorized(a), false);
    assert.equal(await isAuthorized(b), true);
  });

  it("sessão gravada no banco sobrevive ao restart da memória", async () => {
    process.env.FINANCEIRO_ACCESS_CODE = "segredo-bivisoni";
    const cookie = cookieHeader(await issueLoginCookie());
    resetSessions();
    const request = new Request("http://local/api/estado", { headers: { cookie } });
    assert.equal(await isAuthorized(request), true);
  });

  it("logout zera o cookie", () => {
    assert.match(logoutCookie(), /Max-Age=0/);
    assert.match(logoutCookie(), /financeiro_ok=/);
  });

  it("codesEqual é estrito e aceita igualdade", () => {
    assert.equal(codesEqual("abc", "abc"), true);
    assert.equal(codesEqual("abc", "abd"), false);
    assert.equal(codesEqual("", "abc"), false);
  });
});

describe("limite de tentativas — valor-limite", () => {
  it("4 falhas ainda deixam tentar; a 5ª bloqueia só aquele IP", async () => {
    const ip = "203.0.113.10";
    for (let i = 1; i < LOGIN_MAX_FAILS; i += 1) {
      const result = await registerLoginFailure(ip);
      assert.equal(result.blocked, false, `falha ${i} não deveria bloquear`);
    }
    const last = await registerLoginFailure(ip);
    assert.equal(last.blocked, true);
    assert.equal((await isLoginBlocked(ip)).blocked, true);
    assert.equal((await isLoginBlocked("203.0.113.11")).blocked, false);
  });

  it("acerto limpa o contador daquele IP", async () => {
    const ip = "203.0.113.12";
    await registerLoginFailure(ip);
    await registerLoginSuccess(ip);
    assert.equal((await isLoginBlocked(ip)).blocked, false);
  });
});
