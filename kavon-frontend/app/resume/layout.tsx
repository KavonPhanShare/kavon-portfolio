import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Professional Resume & Technical Profile",
  description:
    "Professional software engineering resume, technical background, and competencies of Kavon Campbell.",
};

export default function ResumeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
