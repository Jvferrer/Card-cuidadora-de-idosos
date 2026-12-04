import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { afterEach, describe, it } from "node:test";
import {
  accessCode,
  codesEqual,
  isAuthorized,
  isOpenAccess,
  loginCookie,
  logoutCookie,
  resetSessions,
  revokeRequestSession,
} from "./auth";
import {
  LOGIN_MAX_FAILS,
  isLoginBlocked,
  loginClientKey,
  registerLoginFailure,
  registerLoginSuccess,
  resetLoginAttempts,
} from "./rate-limit";

const originalCode = process.env.FINANCEIRO_ACCESS_CODE;
const originalEnv = process.env.NODE_ENV;

afterEach(() => {
  if (originalCode === undefined) delete process.env.FINANCEIRO_ACCESS_CODE;
  else process.env.FINANCEIRO_ACCESS_CODE = originalCode;
  process.env.NODE_ENV = originalEnv;
  resetLoginAttempts();
  resetSessions();
});

function cookieHeader(setCookie: string): string {
  return setCookie.split(";")[0];
}

describe("tabela de decisão — acesso", () => {
  it("dev sem código fica aberto", () => {
    delete process.env.FINANCEIRO_ACCESS_CODE;
    process.env.NODE_ENV = "development";
    assert.equal(accessCode(), "");
    assert.equal(isOpenAccess(), true);
    assert.equal(isAuthorized(new Request("http://local/api/estado")), true);
  });

  it("produção sem código fecha", () => {
    delete process.env.FINANCEIRO_ACCESS_CODE;
    process.env.NODE_ENV = "production";
    assert.equal(isOpenAccess(), false);
    assert.equal(isAuthorized(new Request("http://local/api/estado")), false);
  });

  it("com código, sem cookie, recusa", () => {
    process.env.FINANCEIRO_ACCESS_CODE = "segredo-bivisoni";
    assert.equal(isOpenAccess(), false);
    assert.equal(isAuthorized(new Request("http://local/api/estado")), false);
  });

  it("com código e sessão emitida, aceita", () => {
    process.env.FINANCEIRO_ACCESS_CODE = "segredo-bivisoni";
    const cookie = cookieHeader(loginCookie());
    const request = new Request("http://local/api/estado", { headers: { cookie } });
    assert.equal(isAuthorized(request), true);
  });

  it("cookie inventado ou HMAC do código não abre", () => {
    process.env.FINANCEIRO_ACCESS_CODE = "segredo-bivisoni";
    const forged = createHmac("sha256", "segredo-bivisoni").update("finance-bivisoni-session").digest("hex");
    const hmacRequest = new Request("http://local/api/estado", {
      headers: { cookie: `financeiro_ok=${forged}` },
    });
    const fakeRequest = new Request("http://local/api/estado", {
      headers: { cookie: `financeiro_ok=${"ab".repeat(32)}` },
    });
    assert.equal(isAuthorized(hmacRequest), false);
    assert.equal(isAuthorized(fakeRequest), false);
  });
});

describe("sessão — transição entrar/sair", () => {
  it("duas sessões convivem; sair de uma não derruba a outra", () => {
    process.env.FINANCEIRO_ACCESS_CODE = "segredo-bivisoni";
    const first = cookieHeader(loginCookie());
    const second = cookieHeader(loginCookie());
    const a = new Request("http://local/api/estado", { headers: { cookie: first } });
    const b = new Request("http://local/api/estado", { headers: { cookie: second } });
    assert.equal(isAuthorized(a), true);
    assert.equal(isAuthorized(b), true);
    revokeRequestSession(a);
    assert.equal(isAuthorized(a), false);
    assert.equal(isAuthorized(b), true);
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
  it("x-real-ip ganha do forwarded; senão usa o último hop", () => {
    const real = new Request("http://local/api/login", {
      headers: { "x-real-ip": "9.9.9.9", "x-forwarded-for": "1.1.1.1, 8.8.8.8" },
    });
    assert.equal(loginClientKey(real), "9.9.9.9");
    const forwarded = new Request("http://local/api/login", {
      headers: { "x-forwarded-for": "1.1.1.1, 8.8.8.8" },
    });
    assert.equal(loginClientKey(forwarded), "8.8.8.8");
  });

  it("4 falhas ainda deixam tentar; a 5ª bloqueia", () => {
    const key = "limite";
    for (let i = 1; i < LOGIN_MAX_FAILS; i += 1) {
      const result = registerLoginFailure(key);
      assert.equal(result.blocked, false, `falha ${i} não deveria bloquear`);
    }
    const last = registerLoginFailure(key);
    assert.equal(last.blocked, true);
    assert.equal(isLoginBlocked(key).blocked, true);
  });

  it("acerto limpa o contador", () => {
    const key = "sucesso";
    registerLoginFailure(key);
    registerLoginSuccess(key);
    assert.equal(isLoginBlocked(key).blocked, false);
  });
});
