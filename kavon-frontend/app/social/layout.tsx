import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    absolute: "LiteSocial | Bare-Bones Social Platform",
  },
  description:
    "Lightweight bare-bones social media platform with home dashboard, user profiles, friends and public feeds, and persistent online/offline direct chat.",
};

export default function SocialLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
