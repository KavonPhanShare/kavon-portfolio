import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    absolute: "Team Secret Chat Room | Ephemeral Passcode Sandbox",
  },
  description:
    "RAM-only ephemeral team chat room protected by an hourly rotating access passcode managed in the Admin Portal.",
};

export default function VaultChatLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
