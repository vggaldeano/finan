import { AppNav } from "@/components/app-nav";
import { NotificationBell } from "@/components/notification-bell";
import { requireUser } from "@/lib/auth/require-user";
import { getUnreadCount } from "@/lib/notifications";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const unread = await getUnreadCount(user);
  return (
    <>
      <div className="lg:pl-60">
        <div className="relative mx-auto min-h-dvh max-w-lg px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-[calc(6rem+env(safe-area-inset-bottom))] lg:max-w-5xl lg:px-8 lg:pt-6 lg:pb-12">
          <div className="absolute top-[max(env(safe-area-inset-top),0.75rem)] right-3 z-10 lg:top-6 lg:right-8">
            <NotificationBell data={{ unread }} />
          </div>
          {children}
        </div>
      </div>
      <AppNav />
    </>
  );
}
