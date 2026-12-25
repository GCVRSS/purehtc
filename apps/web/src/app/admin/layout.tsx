import type { Metadata } from "next";
import { Shell } from "@/components/shell";

export const metadata: Metadata = { robots: { index: false } };

export default function Layout({ children }: LayoutProps<"/admin">) {
  return <Shell area="admin">{children}</Shell>;
}
