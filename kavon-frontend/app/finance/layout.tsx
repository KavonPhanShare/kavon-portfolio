import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Financial Management Application",
  description:
    "Personal financial control center for logging salary income, tracking expenses, establishing category budget thresholds, and configuring target savings goals.",
};

export default function FinanceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
