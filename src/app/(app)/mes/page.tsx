import { redirect } from "next/navigation";
import { currentMonthKey } from "@/lib/month";

export default async function CurrentMonth({ searchParams }: PageProps<"/mes">) {
  const { novo } = await searchParams;
  redirect(`/mes/${currentMonthKey()}${novo ? "?novo=1" : ""}`);
}
