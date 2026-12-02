import { redirect } from "next/navigation";
import { currentMonthKey } from "@/lib/month";

export default function CurrentMonth() {
  redirect(`/mes/${currentMonthKey()}`);
}
