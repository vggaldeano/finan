import { requireUser } from "@/lib/auth/require-user";
import { getUnreadCount } from "@/lib/notifications";

/** Número de não lidas, para o sino se atualizar ao trocar de tela. */
export async function GET() {
  const user = await requireUser();
  return Response.json({ unread: await getUnreadCount(user) }, { headers: { "Cache-Control": "no-store" } });
}
