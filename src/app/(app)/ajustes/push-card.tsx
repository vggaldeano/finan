"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { removePushSubscription, savePushSubscription, sendTestPush } from "./push-actions";

type Prefs = { notifyDue: boolean; notifyChanges: boolean };
type Support = "loading" | "ok" | "ios-install" | "unsupported" | "denied";

function detectSupport(): Support {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia("(display-mode: standalone)").matches;
  if (ios && !installed) return "ios-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return Notification.permission === "denied" ? "denied" : "ok";
}
const noSubscribe = () => () => {};

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64url.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function subscribe(publicKey: string): Promise<PushSubscription> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  if (!registration) throw new Error("sem service worker");
  const options = { userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) };
  try {
    return await registration.pushManager.subscribe(options);
  } catch (err) {
    // inscrição antiga, feita com outra chave: refaz
    const old = await registration.pushManager.getSubscription();
    if (!old) throw err;
    await old.unsubscribe();
    return registration.pushManager.subscribe(options);
  }
}

const HELP: Record<Exclude<Support, "ok" | "loading">, string> = {
  "ios-install":
    "No iPhone, instale o app antes: no Safari, toque em Compartilhar → Adicionar à Tela de Início e abra o finan pelo ícone. É preciso o iOS 16.4 ou mais novo.",
  unsupported: "Este navegador não recebe avisos. Use o Chrome no Android ou o app instalado no iPhone.",
  denied: "Os avisos estão bloqueados para este site. Libere as notificações nos ajustes do aparelho ou do navegador e volte aqui.",
};

export function PushCard({ publicKey, current }: { publicKey: string | null; current: Prefs | null }) {
  const support = useSyncExternalStore<Support>(noSubscribe, detectSupport, () => "loading");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: boolean; text: string }>) {
    setMsg(null);
    startTransition(async () => {
      try {
        setMsg(await action());
      } catch {
        setMsg({ ok: false, text: "Não foi possível concluir. Tente de novo." });
      }
    });
  }

  function save(prefs: Prefs, done: string) {
    run(async () => {
      if (!publicKey) return { ok: false, text: "Avisos indisponíveis." };
      if ((await Notification.requestPermission()) !== "granted") {
        return { ok: false, text: "Os avisos só funcionam com a permissão do aparelho." };
      }
      const sub = (await subscribe(publicKey)).toJSON();
      const r = await savePushSubscription({ endpoint: sub.endpoint, p256dh: sub.keys?.p256dh, auth: sub.keys?.auth, ...prefs });
      return r.ok ? { ok: true, text: done } : { ok: false, text: r.error };
    });
  }

  function disable() {
    run(async () => {
      const r = await removePushSubscription();
      if (!r.ok) return { ok: false, text: r.error };
      const registration = await navigator.serviceWorker.getRegistration("/");
      await (await registration?.pushManager.getSubscription())?.unsubscribe();
      return { ok: true, text: "Avisos desativados neste aparelho." };
    });
  }

  if (!publicKey) {
    return <p className="card p-4 text-sm text-ink-3">Os avisos no celular ainda não foram configurados no servidor. O sino continua funcionando.</p>;
  }
  if (support === "loading") return <div className="card h-24" aria-hidden />;
  if (support !== "ok") return <p className="card p-4 text-sm text-ink-2">{HELP[support]}</p>;

  return (
    <div className="card flex flex-col gap-3 p-4">
      {current ? (
        <>
          {(
            [
              ["notifyDue", "Contas a vencer", "Às 8h, com as contas de hoje e amanhã."],
              ["notifyChanges", "Alterações da família", "Quando a outra pessoa mudar algo no orçamento."],
            ] as const
          ).map(([name, label, hint]) => (
            <label key={name} className="flex items-center justify-between gap-3">
              <span>
                <span className="block font-medium">{label}</span>
                <span className="block text-xs text-ink-3">{hint}</span>
              </span>
              <input
                type="checkbox"
                className="h-6 w-6 shrink-0 accent-[var(--brand)]"
                checked={current[name]}
                disabled={pending}
                onChange={(e) => save({ ...current, [name]: e.target.checked }, "Preferência salva.")}
              />
            </label>
          ))}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  const r = await sendTestPush();
                  return r.ok ? { ok: true, text: "Teste enviado. Ele deve aparecer em instantes." } : { ok: false, text: r.error };
                })
              }
              className="btn-secondary h-11 flex-1"
            >
              Enviar teste
            </button>
            <button type="button" disabled={pending} onClick={disable} className="btn-secondary h-11 flex-1 text-negative">
              Desativar
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-ink-2">
            Receba as contas a vencer e as alterações da outra pessoa. Os avisos não mostram valores.
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() => save({ notifyDue: true, notifyChanges: true }, "Avisos ativados neste aparelho.")}
            className="btn-primary h-11"
          >
            Ativar neste aparelho
          </button>
        </>
      )}
      {msg ? <p role="status" className={`text-sm ${msg.ok ? "text-positive" : "text-negative"}`}>{msg.text}</p> : null}
    </div>
  );
}
