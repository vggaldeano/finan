import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/require-user";
import { getMonthView, getPaymentMethods, getPeople } from "@/lib/finance";
import { currentMonthKey, isMonthKey, monthLabel, todayDayOfMonth } from "@/lib/month";
import { parseOwnerFilter } from "@/lib/owner";
import { MonthScreen } from "./month-screen";

export async function generateMetadata({ params }: PageProps<"/mes/[mes]">): Promise<Metadata> {
  const { mes } = await params;
  return { title: isMonthKey(mes) ? monthLabel(mes) : "Mês" };
}

export default async function MonthPage({ params, searchParams }: PageProps<"/mes/[mes]">) {
  const { mes } = await params;
  if (!isMonthKey(mes)) notFound();
  const { novo, conta, de } = await searchParams;
  const user = await requireUser();
  const people = await getPeople(user.householdId);
  const owner = parseOwnerFilter(de, people);
  const [view, paymentMethods] = await Promise.all([
    getMonthView(user.householdId, mes, owner),
    getPaymentMethods(user.householdId),
  ]);
  return (
    <MonthScreen
      view={view}
      paymentMethods={paymentMethods.map((p) => ({ id: p.id, name: p.name }))}
      currentMonth={currentMonthKey()}
      today={todayDayOfMonth()}
      openNew={novo === "1"}
      people={people}
      owner={owner}
      account={typeof conta === "string" && paymentMethods.some((p) => p.id === conta) ? conta : null}
    />
  );
}
