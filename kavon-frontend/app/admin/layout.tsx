import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin Portal | Portfolio Management",
  description:
    "Administrative dashboard for project record management, database operations, and system administration.",
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
