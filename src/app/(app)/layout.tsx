import { BottomNav, SideNav } from "@/components/nav";
import { ServiceWorkerRegister } from "@/components/sw-register";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen">
      <SideNav />
      <main className="pb-nav mx-auto w-full max-w-2xl px-4 pt-6 md:pb-10 md:pt-10">{children}</main>
      <BottomNav />
      <ServiceWorkerRegister />
    </div>
  );
}
