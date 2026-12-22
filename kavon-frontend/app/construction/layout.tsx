import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Construction Inventory & Quotation Engine",
  description:
    "Track construction materials, define Bills of Materials (BOM) per construction type, generate automated project quotations, and deduct materials from warehouse stock.",
};

export default function ConstructionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
