"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { BRAND, copyrightNotice } from "@/lib/brand";
import {
  type Caixinha,
  type Grupo,
  type Lancamento,
  type Resumo,
  type Status,
  brl,
  formatCompetencia,
  formatVencimento,
  headingMensalidade,
  isPendenciaAnterior,
  nextCompetencia,
  statusLabel,
} from "@/lib/format";

type Estado = {
  competencia: string;
  lancamentos: Lancamento[];
  caixinha: Caixinha;
  resumo: Resumo;
  whatsapp: string;
};

type Tab = "receber" | "lancar" | "lancamentos" | "resumo";

type Draft = {
  nome: string;
  valor: string;
  vencimento: string;
  grupo: Grupo;
  status: Status;
  nota: string;
};

type Toast = { text: string; undo?: boolean };

function emptyDraft(competencia: string): Draft {
  return {
    nome: "",
    valor: "",
    vencimento: `${competencia}-10`,
    grupo: "mensalidade",
    status: "em_aberto",
    nota: "",
  };
}

function draftFrom(item: Lancamento): Draft {
  return {
    nome: item.nome,
    valor: reaisInput(item.valorCentavos),
    vencimento: item.vencimento ?? "",
    grupo: item.grupo,
    status: item.status,
    nota: item.loteTitulo,
  };
}

function reaisInput(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function matchesBusca(item: Lancamento, query: string): boolean {
  if (!query) return true;
  const hay = `${item.nome} ${item.loteTitulo}`.toLowerCase();
  return hay.includes(query);
}

function Brand({ onLogout }: { onLogout?: () => void }) {
  return (
    <div className="brand">
      <img src="/logo-bivisoni.jpg" alt={`Dois pugs, símbolo da ${BRAND.name}`} width={52} height={52} />
      <div className="brand-copy">
        <strong>{BRAND.name}</strong>
        <small>{BRAND.tagline}</small>
      </div>
      {onLogout ? (
        <button className="ghost sair" type="button" onClick={onLogout}>
          Sair
        </button>
      ) : null}
    </div>
  );
}

export default function Page() {
  const [needsCode, setNeedsCode] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [code, setCode] = useState("");
  const [showCode, setShowCode] = useState(true);
  const [loginError, setLoginError] = useState("");
  const [estado, setEstado] = useState<Estado | null>(null);
  const [tab, setTab] = useState<Tab>("receber");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [edit, setEdit] = useState<Lancamento | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft("2026-12"));
  const [caixaOpen, setCaixaOpen] = useState(false);
  const [saldoDraft, setSaldoDraft] = useState("");
  const [negativoDraft, setNegativoDraft] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [mesOpen, setMesOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busca, setBusca] = useState("");
  const [undo, setUndo] = useState<{ id: string; status: Status } | null>(null);
  const [bootError, setBootError] = useState("");

  function sessionLost() {
    setNeedsCode(true);
    setAuthed(false);
    setEstado(null);
    setEdit(null);
    setCaixaOpen(false);
    setMesOpen(false);
    setConfirmDelete(false);
    setUndo(null);
  }

  async function load() {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch("/api/estado", { credentials: "same-origin", signal: ctrl.signal });
      if (res.status === 401) {
        sessionLost();
        return;
      }
      const data = (await res.json().catch(() => null)) as Estado | null;
      if (!res.ok || !data?.lancamentos) {
        if (estado) setToast({ text: "Não foi possível atualizar" });
        else setBootError("Não foi possível carregar as cobranças.");
        return;
      }
      setBootError("");
      setAuthed(true);
      setEstado(data);
    } catch {
      if (estado) setToast({ text: "A conexão demorou. Tente de novo." });
      else setBootError("A conexão demorou. Tente de novo.");
    } finally {
      clearTimeout(timer);
    }
  }

  async function boot(manual = false) {
    if (manual) setBootError("");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch("/api/login", { credentials: "same-origin", signal: ctrl.signal });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; needsCode?: boolean } | null;
      if (!data || typeof data.ok !== "boolean") {
        if (manual) setBootError("Não foi possível abrir o painel.");
        return;
      }
      setNeedsCode(Boolean(data.needsCode));
      if (data.ok) {
        setAuthed(true);
        await load();
      }
    } catch {
      if (manual) setBootError("A conexão demorou. Tente de novo.");
    } finally {
      clearTimeout(timer);
    }
  }

  useEffect(() => {
    void boot(false);
  }, []);

  async function login(event: FormEvent) {
    event.preventDefault();
    setLoginError("");
    if (!code.trim()) {
      setLoginError("Informe o código.");
      return;
    }
    setLoggingIn(true);
    const res = await fetch("/api/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code }),
    });
    setLoggingIn(false);
    if (res.status === 429) {
      setLoginError("Muitas tentativas. Espere alguns minutos e tente de novo.");
      return;
    }
    if (res.status >= 500) {
      setLoginError("Não foi possível entrar agora. Tente de novo.");
      return;
    }
    if (!res.ok) {
      setLoginError("Código incorreto.");
      return;
    }
    setCode("");
    setAuthed(true);
    await load();
  }

  async function logout() {
    await fetch("/api/login", { method: "DELETE", credentials: "same-origin" });
    setEstado(null);
    setAuthed(false);
    setCode("");
    setLoginError("");
    setTab("receber");
    setEdit(null);
    setUndo(null);
    const status = (await fetch("/api/login", { credentials: "same-origin" }).then((r) => r.json())) as {
      needsCode: boolean;
    };
    setNeedsCode(status.needsCode);
  }

  async function setStatus(id: string, status: Status, fromUndo = false) {
    const previous = estado?.lancamentos.find((item) => item.id === id)?.status;
    setBusy(true);
    const res = await fetch(`/api/lancamentos/${id}`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setBusy(false);
    if (res.status === 401) {
      sessionLost();
      return;
    }
    if (!res.ok) {
      setToast({ text: "Não foi possível atualizar" });
      return;
    }
    setEdit(null);
    if (status === "pago" && previous && previous !== "pago" && !fromUndo) {
      setUndo({ id, status: previous });
      setToast({ text: "Recebimento marcado", undo: true });
    } else if (fromUndo) {
      setUndo(null);
      setToast({ text: "Recebimento desfeito" });
    } else {
      setUndo(null);
      setToast({ text: "Cobrança atualizada" });
    }
    await load();
  }

  async function saveDraft(event: FormEvent, id?: string) {
    event.preventDefault();
    setBusy(true);
    const payload = {
      nome: draft.nome,
      valor: draft.valor,
      vencimento: draft.vencimento || null,
      grupo: draft.grupo,
      status: draft.status,
      nota: draft.nota,
    };
    const res = await fetch(id ? `/api/lancamentos/${id}` : "/api/lancamentos", {
      method: id ? "PATCH" : "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    setBusy(false);
    if (res.status === 401) {
      sessionLost();
      return;
    }
    if (!res.ok) {
      setToast({ text: "Não foi possível salvar a cobrança" });
      return;
    }
    setEdit(null);
    setConfirmDelete(false);
    setDraft(emptyDraft(estado?.competencia ?? "2026-12"));
    setToast({ text: id ? "Cobrança atualizada" : "Cobrança lançada" });
    setTab("receber");
    await load();
  }

  async function removeLancamento(id: string) {
    setBusy(true);
    const res = await fetch(`/api/lancamentos/${id}`, { method: "DELETE", credentials: "same-origin" });
    setBusy(false);
    if (res.status === 401) {
      sessionLost();
      return;
    }
    if (!res.ok) {
      setToast({ text: "Não foi possível excluir" });
      return;
    }
    setEdit(null);
    setConfirmDelete(false);
    setToast({ text: "Cobrança excluída" });
    await load();
  }

  async function saveCaixinha(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const res = await fetch("/api/caixinha", {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ saldo: saldoDraft, negativo: negativoDraft }),
    });
    setBusy(false);
    if (res.status === 401) {
      sessionLost();
      return;
    }
    if (!res.ok) {
      setToast({ text: "Não foi possível salvar a caixinha" });
      return;
    }
    setCaixaOpen(false);
    setToast({ text: "Caixinha atualizada" });
    await load();
  }

  async function abrirProximoMes() {
    setBusy(true);
    const res = await fetch("/api/competencia", { method: "POST", credentials: "same-origin" });
    setBusy(false);
    if (res.status === 401) {
      sessionLost();
      return;
    }
    if (!res.ok) {
      setToast({ text: "Não foi possível abrir o próximo mês" });
      return;
    }
    setMesOpen(false);
    setTab("receber");
    setEstado(await res.json());
    setToast({ text: "Próximo mês aberto" });
  }

  async function sendWhatsApp() {
    if (!estado) return;
    const text = estado.whatsapp;
    const copy = navigator.clipboard
      ? navigator.clipboard.writeText(text).then(() => true).catch(() => false)
      : Promise.resolve(false);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: BRAND.name, text });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    const copied = await copy;
    setToast({ text: copied ? "Copiado. Cole no WhatsApp." : "Não foi possível copiar" });
  }

  const query = busca.trim().toLowerCase();

  const abertos = useMemo(
    () =>
      (estado?.lancamentos.filter((item) => item.status !== "pago") ?? []).slice().sort((a, b) => {
        if (a.status === "atrasado" && b.status !== "atrasado") return -1;
        if (a.status !== "atrasado" && b.status === "atrasado") return 1;
        if (a.status === "atrasado" && b.status === "atrasado") {
          return (a.vencimento ?? "").localeCompare(b.vencimento ?? "");
        }
        return a.ordem - b.ordem;
      }),
    [estado],
  );

  const abertosFiltrados = useMemo(
    () => abertos.filter((item) => matchesBusca(item, query)),
    [abertos, query],
  );

  const cobrancasAgrupadas = useMemo(() => {
    const map = new Map<string, Lancamento[]>();
    for (const item of abertosFiltrados) {
      const key =
        item.status === "atrasado"
          ? "atraso"
          : item.grupo === "extra"
            ? "extras"
            : item.vencimento
              ? item.vencimento
              : "sem-vencimento";
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [abertosFiltrados]);

  const gruposMensalidade = useMemo(() => {
    const map = new Map<string, Lancamento[]>();
    for (const item of estado?.lancamentos.filter((l) => l.grupo === "mensalidade") ?? []) {
      if (!matchesBusca(item, query)) continue;
      const key = item.vencimento ?? "sem-vencimento";
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [estado, query]);

  const extras = useMemo(() => {
    const items = (estado?.lancamentos.filter((item) => item.grupo === "extra") ?? []).filter((item) =>
      matchesBusca(item, query),
    );
    const lotes = new Map<string, Lancamento[]>();
    const avulsos: Lancamento[] = [];
    for (const item of items) {
      if (!item.lote) {
        avulsos.push(item);
        continue;
      }
      const list = lotes.get(item.lote) ?? [];
      list.push(item);
      lotes.set(item.lote, list);
    }
    return { lotes: [...lotes.values()], avulsos };
  }, [estado, query]);

  const novos = (estado?.lancamentos.filter((item) => item.grupo === "novo") ?? []).filter((item) =>
    matchesBusca(item, query),
  );
  const nomesClientes = useMemo(() => {
    const names = new Set((estado?.lancamentos ?? []).map((item) => item.nome));
    return [...names].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [estado]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), toast.undo ? 5000 : 1800);
    return () => clearTimeout(id);
  }, [toast]);

  if (!authed) {
    return (
      <div className="gate">
        <form onSubmit={login}>
          <Brand />
          <h1>Entrar</h1>
          <p className="note">Código da empresa. Quem tiver o código abre o painel.</p>
          <div className="code-field">
            <input
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (loginError) setLoginError("");
              }}
              type={showCode ? "text" : "password"}
              inputMode="text"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              autoFocus
              placeholder="Código de acesso"
              aria-label="Código de acesso"
              aria-invalid={loginError ? true : undefined}
            />
            <button type="button" className="ghost code-toggle" onClick={() => setShowCode((v) => !v)}>
              {showCode ? "Ocultar" : "Mostrar"}
            </button>
          </div>
          {loginError ? <p className="error">{loginError}</p> : null}
          {bootError ? <p className="error">{bootError}</p> : null}
          <button className="pay" type="submit" disabled={loggingIn}>
            {loggingIn ? "Entrando…" : "Entrar"}
          </button>
        </form>
        <p className="legal">{copyrightNotice()}</p>
      </div>
    );
  }

  if (!estado && authed && !bootError) {
    return (
      <div className="app">
        <Brand onLogout={needsCode ? logout : undefined} />
        <p className="note">Abrindo o mês…</p>
        <p className="legal">{copyrightNotice()}</p>
      </div>
    );
  }

  if (!estado && authed && bootError) {
    return (
      <div className="app">
        <Brand onLogout={needsCode ? logout : undefined} />
        <p className="error">{bootError}</p>
        <button className="pay" type="button" onClick={() => void boot(true)}>
          Tentar de novo
        </button>
        <p className="legal">{copyrightNotice()}</p>
      </div>
    );
  }

  const { resumo, caixinha } = estado;
  const pct = resumo.previstoCentavos
    ? Math.round((resumo.recebidoCentavos / resumo.previstoCentavos) * 100)
    : 0;
  const mes = formatCompetencia(estado.competencia);
  const showBusca = tab === "receber" || tab === "lancamentos";

  return (
    <div className="app">
      <Brand onLogout={needsCode ? logout : undefined} />
      <header className="hero">
        <p>Cobranças · {mes}</p>
        <h1>{brl(resumo.aReceberCentavos)}</h1>
        <p className="sub">
          a receber este mês · {brl(resumo.recebidoCentavos)} já recebidos de {brl(resumo.previstoCentavos)}
        </p>
        <div className="hero-actions">
          <button className="copy" type="button" onClick={sendWhatsApp}>
            WhatsApp
          </button>
        </div>
      </header>

      <nav className="tabs" aria-label="Módulos do painel">
        <button type="button" className={tab === "receber" ? "active" : ""} onClick={() => setTab("receber")}>
          Cobrar ({abertos.length})
        </button>
        <button
          type="button"
          className={tab === "lancamentos" ? "active" : ""}
          onClick={() => setTab("lancamentos")}
        >
          Clientes
        </button>
        <button
          type="button"
          className={tab === "lancar" ? "active" : ""}
          onClick={() => {
            setDraft(emptyDraft(estado.competencia));
            setTab("lancar");
          }}
        >
          Lançar
        </button>
        <button type="button" className={tab === "resumo" ? "active" : ""} onClick={() => setTab("resumo")}>
          Mês
        </button>
      </nav>
      <p className="module-hint">
        {tab === "receber"
          ? "Quem ainda deve. Toque em Recebi quando o dinheiro entrar."
          : tab === "lancamentos"
            ? "Todas as mensalidades e os serviços extras."
            : tab === "lancar"
              ? "Nova cobrança: mensalidade, extra ou cliente novo."
              : "Totais da empresa, caixinha, WhatsApp e o próximo mês."}
      </p>

      {showBusca ? (
        <input
          className="busca"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          type="search"
          placeholder="Buscar cliente"
          aria-label="Buscar cliente"
        />
      ) : null}

      {tab === "receber" ? (
        <section>
          {abertos.length === 0 ? (
            <p className="empty">Nenhuma cobrança em aberto neste mês.</p>
          ) : cobrancasAgrupadas.length === 0 ? (
            <p className="empty">Nenhuma cobrança com esse nome.</p>
          ) : (
            cobrancasAgrupadas.map(([due, items]) => (
              <div key={due}>
                <h2 className="section-title">
                  {due === "atraso"
                    ? "Atrasadas"
                    : due === "extras"
                      ? "Serviços extras"
                      : due === "sem-vencimento"
                        ? "Sem vencimento"
                        : isPendenciaAnterior(due, estado.competencia)
                          ? `Pendência anterior ${formatVencimento(due)}`
                          : `Vence ${formatVencimento(due)}`}
                </h2>
                <div className="list">
                  {items.map((item) => (
                    <article className="row" key={item.id}>
                      <button
                        type="button"
                        className="row-main"
                        onClick={() => {
                          setEdit(item);
                          setDraft(draftFrom(item));
                          setConfirmDelete(false);
                        }}
                      >
                        <strong>
                          {item.nome} <span className={`tag ${item.status}`}>{statusLabel(item.status)}</span>
                        </strong>
                        <small>
                          {brl(item.valorCentavos)}
                          {item.vencimento ? ` · vence ${formatVencimento(item.vencimento)}` : ""}
                          {item.loteTitulo ? ` · ${item.loteTitulo}` : ""}
                        </small>
                      </button>
                      <button className="pay" disabled={busy} onClick={() => setStatus(item.id, "pago")}>
                        Recebi
                      </button>
                    </article>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>
      ) : null}

      {tab === "lancar" ? (
        <section>
          <h2 className="section-title">Nova cobrança</h2>
          {nomesClientes.length > 0 ? (
            <div className="chips">
              {nomesClientes.map((nome) => (
                <button
                  key={nome}
                  type="button"
                  className={draft.nome === nome ? "chip active" : "chip"}
                  onClick={() => setDraft((current) => ({ ...current, nome }))}
                >
                  {nome}
                </button>
              ))}
            </div>
          ) : null}
          <CobrancaForm
            draft={draft}
            busy={busy}
            submitLabel="Lançar cobrança"
            onChange={setDraft}
            onSubmit={(event) => saveDraft(event)}
          />
        </section>
      ) : null}

      {tab === "lancamentos" ? (
        <section>
          {gruposMensalidade.length === 0 && extras.lotes.length === 0 && extras.avulsos.length === 0 && novos.length === 0 ? (
            <p className="empty">{query ? "Nenhum cliente com esse nome." : "Nenhuma cobrança neste mês."}</p>
          ) : null}
          {gruposMensalidade.map(([due, items]) => (
            <div key={due}>
              <h2 className="section-title">{headingMensalidade(due, estado.competencia)}</h2>
              <div className="list">
                {items.map((item) => (
                  <LancamentoRow
                    key={item.id}
                    item={item}
                    busy={busy}
                    onPaid={() => setStatus(item.id, "pago")}
                    onEdit={() => {
                      setEdit(item);
                      setDraft(draftFrom(item));
                      setConfirmDelete(false);
                    }}
                  />
                ))}
              </div>
            </div>
          ))}

          {extras.lotes.length > 0 || extras.avulsos.length > 0 ? (
            <>
              <h2 className="section-title">Serviços extras</h2>
              <div className="list">
                {extras.lotes.map((parts) => {
                  const head = parts[0];
                  const loteValor = parts.reduce((sum, part) => sum + part.valorCentavos, 0);
                  return (
                    <article className="lote" key={head.lote}>
                      <div className="lote-head">
                        <strong>{head.loteTitulo}</strong>
                        <span>{brl(loteValor)}</span>
                      </div>
                      {parts.map((item) => (
                        <LancamentoRow
                          key={item.id}
                          item={item}
                          busy={busy}
                          onPaid={() => setStatus(item.id, "pago")}
                          onEdit={() => {
                            setEdit(item);
                            setDraft(draftFrom(item));
                            setConfirmDelete(false);
                          }}
                        />
                      ))}
                    </article>
                  );
                })}
                {extras.avulsos.map((item) => (
                  <LancamentoRow
                    key={item.id}
                    item={item}
                    busy={busy}
                    onPaid={() => setStatus(item.id, "pago")}
                    onEdit={() => {
                      setEdit(item);
                      setDraft(draftFrom(item));
                      setConfirmDelete(false);
                    }}
                  />
                ))}
              </div>
            </>
          ) : null}

          {novos.length > 0 ? (
            <>
              <h2 className="section-title">Clientes novos</h2>
              <div className="list">
                {novos.map((item) => (
                  <LancamentoRow
                    key={item.id}
                    item={item}
                    busy={busy}
                    onPaid={() => setStatus(item.id, "pago")}
                    onEdit={() => {
                      setEdit(item);
                      setDraft(draftFrom(item));
                      setConfirmDelete(false);
                    }}
                  />
                ))}
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {tab === "resumo" ? (
        <section className="list">
          <div className="grid">
            <div className="metric">
              <span>Previsto no mês</span>
              <b>{brl(resumo.previstoCentavos)}</b>
            </div>
            <div className="metric">
              <span>Já recebido</span>
              <b>{brl(resumo.recebidoCentavos)}</b>
            </div>
            <div className="metric">
              <span>Em cobrança</span>
              <b>{brl(resumo.pendenteCentavos)}</b>
            </div>
            <div className={`metric${resumo.atrasoCentavos > 0 ? " alert" : ""}`}>
              <span>Em atraso</span>
              <b>{brl(resumo.atrasoCentavos)}</b>
            </div>
            <button
              className="metric"
              type="button"
              onClick={() => {
                setSaldoDraft(reaisInput(caixinha.saldoCentavos));
                setNegativoDraft(reaisInput(caixinha.negativoCentavos));
                setCaixaOpen(true);
              }}
            >
              <span>Caixinha</span>
              <b>{brl(caixinha.saldoCentavos)}</b>
            </button>
            <div className="metric">
              <span>Saldo negativo</span>
              <b>{brl(caixinha.negativoCentavos)}</b>
            </div>
          </div>
          <div className="bar" aria-hidden="true">
            <i style={{ width: `${pct}%`, background: "var(--green)" }} />
          </div>
          <p className="note">{pct}% do mês já entrou</p>
          <article className="row">
            <div>
              <strong>Fechamento de {mes}</strong>
              <small>
                Previsto {brl(resumo.previstoCentavos)} · recebido {brl(resumo.recebidoCentavos)}
              </small>
            </div>
          </article>
          <article className="row">
            <div>
              <strong>Ainda a receber</strong>
              <small>
                {brl(resumo.aReceberCentavos)} em cobrança
                {resumo.atrasoCentavos > 0 ? ` · ${brl(resumo.atrasoCentavos)} em atraso` : ""}
              </small>
            </div>
          </article>
          <article className="row">
            <div>
              <strong>Caixinha</strong>
              <small>
                Saldo {brl(caixinha.saldoCentavos)} · negativo {brl(caixinha.negativoCentavos)}
              </small>
            </div>
            <button
              className="ghost"
              type="button"
              onClick={() => {
                setSaldoDraft(reaisInput(caixinha.saldoCentavos));
                setNegativoDraft(reaisInput(caixinha.negativoCentavos));
                setCaixaOpen(true);
              }}
            >
              Editar
            </button>
          </article>
          <pre className="empty whatsapp-preview">{estado.whatsapp}</pre>
          <button className="copy" type="button" onClick={sendWhatsApp}>
            WhatsApp
          </button>
          <button className="pay" type="button" disabled={busy} onClick={() => setMesOpen(true)}>
            Abrir {formatCompetencia(nextCompetencia(estado.competencia))}
          </button>
        </section>
      ) : null}

      {edit ? (
        <div
          className="sheet"
          onClick={() => {
            setEdit(null);
            setConfirmDelete(false);
          }}
        >
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            {confirmDelete ? (
              <>
                <h2>Excluir cobrança?</h2>
                <p className="note">
                  {edit.nome} · {brl(edit.valorCentavos)}. Isso não dá para desfazer.
                </p>
                <button className="danger" type="button" disabled={busy} onClick={() => removeLancamento(edit.id)}>
                  Excluir
                </button>
                <button className="ghost" type="button" onClick={() => setConfirmDelete(false)}>
                  Voltar
                </button>
              </>
            ) : (
              <>
                <h2>Atualizar cobrança</h2>
                <CobrancaForm
                  draft={draft}
                  busy={busy}
                  submitLabel="Salvar alterações"
                  onChange={setDraft}
                  onSubmit={(event) => saveDraft(event, edit.id)}
                />
                <button className="danger" type="button" disabled={busy} onClick={() => setConfirmDelete(true)}>
                  Excluir cobrança
                </button>
                <button
                  className="ghost"
                  type="button"
                  onClick={() => {
                    setEdit(null);
                    setConfirmDelete(false);
                  }}
                >
                  Cancelar
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}

      {caixaOpen ? (
        <div className="sheet" onClick={() => setCaixaOpen(false)}>
          <form onClick={(e) => e.stopPropagation()} onSubmit={saveCaixinha}>
            <h2>Caixinha</h2>
            <label>
              Saldo atual
              <input
                value={saldoDraft}
                onChange={(e) => setSaldoDraft(e.target.value)}
                inputMode="decimal"
              />
            </label>
            <label>
              Saldo negativo
              <input
                value={negativoDraft}
                onChange={(e) => setNegativoDraft(e.target.value)}
                inputMode="decimal"
              />
            </label>
            <button className="pay" disabled={busy} type="submit">
              Salvar
            </button>
            <button className="ghost" type="button" onClick={() => setCaixaOpen(false)}>
              Cancelar
            </button>
          </form>
        </div>
      ) : null}

      {mesOpen ? (
        <div className="sheet" onClick={() => setMesOpen(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h2>Abrir {formatCompetencia(nextCompetencia(estado.competencia))}?</h2>
            <p className="note">
              Cria as mensalidades do mês novo. Quem não pagou fica em atraso. A caixinha não muda.
            </p>
            <button className="pay" type="button" disabled={busy} onClick={abrirProximoMes}>
              Abrir próximo mês
            </button>
            <button className="ghost" type="button" onClick={() => setMesOpen(false)}>
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {toast ? (
        <p className="toast">
          <span>{toast.text}</span>
          {toast.undo && undo ? (
            <button type="button" disabled={busy} onClick={() => setStatus(undo.id, undo.status, true)}>
              Desfazer
            </button>
          ) : null}
        </p>
      ) : null}
      <p className="legal">{copyrightNotice()}</p>
    </div>
  );
}

function LancamentoRow({
  item,
  busy,
  onPaid,
  onEdit,
}: {
  item: Lancamento;
  busy: boolean;
  onPaid: () => void;
  onEdit: () => void;
}) {
  return (
    <article className="row">
      <button type="button" className="row-main" onClick={onEdit}>
        <strong>
          {item.nome} <span className={`tag ${item.status}`}>{statusLabel(item.status)}</span>
        </strong>
        <small>{brl(item.valorCentavos)}</small>
      </button>
      {item.status !== "pago" ? (
        <button className="pay" disabled={busy} onClick={onPaid}>
          Recebi
        </button>
      ) : (
        <button className="ghost" type="button" onClick={onEdit}>
          Editar
        </button>
      )}
    </article>
  );
}

function CobrancaForm({
  draft,
  busy,
  submitLabel,
  onChange,
  onSubmit,
}: {
  draft: Draft;
  busy: boolean;
  submitLabel: string;
  onChange: (draft: Draft) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <form className="cobranca-form" onSubmit={onSubmit}>
      <label>
        Cliente
        <input
          value={draft.nome}
          onChange={(e) => onChange({ ...draft, nome: e.target.value })}
          placeholder="Nome do cliente"
          autoComplete="name"
          required
        />
      </label>
      <label>
        Valor
        <input
          value={draft.valor}
          onChange={(e) => onChange({ ...draft, valor: e.target.value })}
          inputMode="decimal"
          placeholder="0,00"
          required
        />
      </label>
      <label>
        Vencimento
        <input
          type="date"
          value={draft.vencimento}
          onChange={(e) => onChange({ ...draft, vencimento: e.target.value })}
        />
      </label>
      <label>
        Tipo
        <select
          value={draft.grupo}
          onChange={(e) => onChange({ ...draft, grupo: e.target.value as Grupo })}
        >
          <option value="mensalidade">Mensalidade</option>
          <option value="extra">Serviço extra</option>
          <option value="novo">Cliente novo</option>
        </select>
      </label>
      <label>
        Status
        <select
          value={draft.status}
          onChange={(e) => onChange({ ...draft, status: e.target.value as Status })}
        >
          <option value="em_aberto">Em aberto</option>
          <option value="pendente">Pendente</option>
          <option value="atrasado">Em atraso</option>
          <option value="pago">Pago</option>
        </select>
      </label>
      <label>
        Observação
        <input
          value={draft.nota}
          onChange={(e) => onChange({ ...draft, nota: e.target.value })}
          placeholder="Opcional"
        />
      </label>
      <button className="pay" disabled={busy} type="submit">
        {submitLabel}
      </button>
    </form>
  );
}
