import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    absolute: "Team Password Vault | Encrypted Shared Credentials",
  },
  description:
    "AES-256-GCM encrypted team password and account vault protected by an hourly rotating access code from the Admin Portal.",
};

export default function VaultLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
