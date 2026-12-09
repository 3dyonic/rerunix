import type { Metadata } from "next";
import type { ReactNode } from "react";
import { headers } from "next/headers";
import "./globals.css";
import { Shell } from "@/components/shell/Shell";
import { getSnapshot, mcpConfigured } from "@/lib/server";

export const metadata: Metadata = {
  title: { default: "Rerunix", template: "%s · Rerunix" },
  description: "Does your skill really do the job it needs to?",
  icons: { icon: "/logo.png" },
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  const snap = await getSnapshot();
  const host = (await headers()).get("host") ?? "localhost:6060";
  const port = host.split(":")[1] ?? "80";
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Shell snap={snap} port={port} mcp={snap.sample || mcpConfigured()}>
          {children}
        </Shell>
      </body>
    </html>
  );
}
