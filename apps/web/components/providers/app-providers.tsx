"use client";

import { useEffect, useState } from "react";
import { ThemeProvider } from "next-themes";
import { BackendStatusInit } from "@/lib/backend-status-store";
import { ToastProvider } from "@/components/ui/toast";
import { useAtmosphere } from "@/hooks/use-atmosphere";

function AtmosphereSync() {
  const [atmosphere] = useAtmosphere();
  useEffect(() => {
    document.documentElement.dataset.atmosphere = atmosphere;
  }, [atmosphere]);
  return null;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <ThemeProvider attribute="data-theme" defaultTheme="dark" enableSystem>
      <ToastProvider>
        <BackendStatusInit />
        <AtmosphereSync />
        {children}
      </ToastProvider>
    </ThemeProvider>
  );
}
