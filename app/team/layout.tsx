import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "TCL Team Portal — Cricket Intelligence & Scouting",
  description: "Dedicated team portal for squad analytics, player intelligence, and opposition scouting",
};

export default function TeamPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen w-full bg-[#F8FAFC] text-[#0F172A] relative z-20 selection:bg-blue-100 selection:text-blue-900">
      {children}
    </div>
  );
}
