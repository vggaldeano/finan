import { BottomNav } from "@/components/bottom-nav";
import { requireUser } from "@/lib/auth/require-user";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  await requireUser();
  return (
    <>
      <div className="mx-auto min-h-dvh max-w-md px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-28">{children}</div>
      <BottomNav />
    </>
  );
}
