"use client";
import * as React from "react";
import { ToastProvider } from "@/components/ui/toast";
import { AccessProvider } from "@/hooks/use-access";

export function Providers({ children }: { children: React.ReactNode }) {
  React.useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return (
    <ToastProvider>
      <AccessProvider>{children}</AccessProvider>
    </ToastProvider>
  );
}
