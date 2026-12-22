import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Homelab Systems & Network Monitor",
  description:
    "Real-time Raspberry Pi hardware metrics, Docker container monitoring matrix, and homelab network service health pinger.",
};

export default function MonitorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
