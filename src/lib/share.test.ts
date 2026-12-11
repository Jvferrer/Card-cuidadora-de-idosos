import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shareChargeSummary, whatsappHref } from "./share";

describe("shareChargeSummary — toque do WhatsApp", () => {
  it("começa a copiar antes de esperar o share", async () => {
    const order: string[] = [];
    let finishCopy: (ok: boolean) => void = () => {};
    const copyStarted = new Promise<boolean>((resolve) => {
      finishCopy = resolve;
    });

    const result = shareChargeSummary("resumo", "Finance", {
      writeText: async () => {
        order.push("copy");
        if (!(await copyStarted)) throw new Error("clipboard");
      },
      share: async () => {
        order.push("share");
        throw new Error("share indisponível");
      },
    });

    assert.deepEqual(order, ["copy", "share"]);
    finishCopy(true);
    assert.equal(await result, "copied");
  });

  it("share ok encerra sem toast de copiar", async () => {
    const result = await shareChargeSummary("resumo", "Finance", {
      writeText: async () => {},
      share: async () => {},
    });
    assert.equal(result, "shared");
  });

  it("cancelar o share não cai no fallback", async () => {
    const result = await shareChargeSummary("resumo", "Finance", {
      writeText: async () => {},
      share: async () => {
        throw new DOMException("The user aborted a request.", "AbortError");
      },
    });
    assert.equal(result, "cancelled");
  });

  it("sem share, clipboard ok copia", async () => {
    const result = await shareChargeSummary("resumo", "Finance", {
      writeText: async () => {},
    });
    assert.equal(result, "copied");
  });

  it("sem clipboard abre o WhatsApp", async () => {
    const opened: string[] = [];
    const result = await shareChargeSummary("olá", "Finance", {
      open: (url) => opened.push(url),
    });
    assert.equal(result, "opened");
    assert.equal(opened[0], whatsappHref("olá"));
  });
});
