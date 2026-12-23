import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    absolute: "Sterling & Reid Chambers | Jamaican Conveyancing Law Practice",
  },
  description:
    "Specialized real estate and conveyancing legal chambers in Jamaica. Torrens title verification, diaspora property acquisitions, agreements for sale, and stamp duty estimation.",
};

export default function ConveyancingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
