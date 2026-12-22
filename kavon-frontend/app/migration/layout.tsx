import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Universal Database Migration System",
  description:
    "Cross-database schema AST translator and streaming migration engine supporting SQL Server, Snowflake, MongoDB, PostgreSQL, MySQL, and SQLite.",
};

export default function MigrationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
