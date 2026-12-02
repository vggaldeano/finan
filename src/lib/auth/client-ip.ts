import "server-only";
import { headers } from "next/headers";

/** IP do cliente, considerando o proxy reverso da hospedagem (X-Forwarded-For). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || h.get("x-real-ip")?.trim() || "desconhecido";
  return ip.slice(0, 64);
}
