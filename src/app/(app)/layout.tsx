import { BottomNav } from "@/components/bottom-nav";
import { NotificationBell } from "@/components/notification-bell";
import { requireUser } from "@/lib/auth/require-user";
import { getUnreadCount } from "@/lib/notifications";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const unread = await getUnreadCount(user);
  return (
    <>
      <div className="mx-auto min-h-dvh max-w-md px-4 pt-[max(env(safe-area-inset-top),0.5rem)] pb-28">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-sm font-semibold text-ink-3">finan</span>
          <NotificationBell data={{ unread }} />
        </div>
        {children}
      </div>
      <BottomNav />
    </>
  );
}
