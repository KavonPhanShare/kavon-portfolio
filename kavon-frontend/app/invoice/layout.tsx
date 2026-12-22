import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    absolute: "Client Invoicing & Billing Suite | Kavon Campbell",
  },
  description:
    "Professional client invoicing tool for software engineering, cloud migrations, and technical consulting. Create, track, print, and export PDF invoices.",
};

export default function InvoiceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
