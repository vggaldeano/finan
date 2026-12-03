import "server-only";
import { sendNotification, WebPushError } from "web-push";
import { db } from "./db";
import { changesPayload, isAllowedEndpoint, type PushPayload } from "./push-policy";

/** Espera o "Desfazer" (5 s) e junta alterações seguidas em um aviso só. */
const CHANGE_DELAY_MS = 8_000;
const CHANGE_GROUP_MS = 10 * 60_000;

/** Chaves de envio, ou null se os avisos no celular não foram configurados. */
export function pushConfig() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

type Target = { id: string; endpoint: string; p256dh: string; auth: string };

/** Envia a um aparelho. Inscrição que não existe mais (404/410) é apagada. */
export async function sendPush(target: Target, payload: PushPayload): Promise<boolean> {
  const vapidDetails = pushConfig();
  if (!vapidDetails || !isAllowedEndpoint(target.endpoint)) return false;
  try {
    await sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(payload),
      { vapidDetails, TTL: 12 * 3600, timeout: 10_000 },
    );
    return true;
  } catch (err) {
    const status = err instanceof WebPushError ? err.statusCode : null;
    if (status === 404 || status === 410) await db.pushSubscription.deleteMany({ where: { id: target.id } });
    // sem o erro completo: ele traz o endereço do aparelho
    else console.error("[avisos] falha no envio:", status ?? (err instanceof Error ? err.message : "desconhecida"));
    return false;
  }
}

/** Avisa no celular quem recebeu estas notificações. Nunca lança erro. */
export async function pushChanges(notificationIds: string[]): Promise<void> {
  if (!pushConfig()) return;
  try {
    await new Promise((resolve) => setTimeout(resolve, CHANGE_DELAY_MS));
    const created = await db.notification.findMany({ where: { id: { in: notificationIds }, readAt: null } });
    for (const n of created) {
      if (!n.actorId) continue;
      const sameActor = { userId: n.userId, actorId: n.actorId, type: "CHANGE" as const, readAt: null };
      // se já veio outra alteração depois, o envio dela cobre esta
      const newer = await db.notification.count({ where: { ...sameActor, createdAt: { gt: n.createdAt } } });
      if (newer > 0) continue;
      const targets = await db.pushSubscription.findMany({
        where: { notifyChanges: true, session: { userId: n.userId, expiresAt: { gt: new Date() } } },
      });
      if (targets.length === 0) continue;
      const [group, actor] = await Promise.all([
        db.notification.findMany({
          where: { ...sameActor, createdAt: { gte: new Date(n.createdAt.getTime() - CHANGE_GROUP_MS) } },
          select: { title: true },
        }),
        db.user.findUnique({ where: { id: n.actorId }, select: { name: true } }),
      ]);
      const payload = changesPayload(actor?.name ?? "Alguém", group.map((g) => g.title));
      await Promise.all(targets.map((t) => sendPush(t, payload)));
    }
  } catch (err) {
    console.error("[avisos] falha ao avisar alteração:", err);
  }
}
