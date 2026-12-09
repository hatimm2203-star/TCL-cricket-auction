"use client";

import { useRouter } from "next/navigation";
import { ShieldAlert, LogOut } from "lucide-react";
import { clearSession } from "@/lib/session";

export default function TeamUnauthorizedPage() {
  const router = useRouter();

  const handleLogout = async () => {
    await fetch("/api/portal/auth/logout", { method: "POST" }).catch(() => null);
    clearSession();
    router.replace("/team/login");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] px-4">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-7 h-7 text-amber-600" />
        </div>
        <h1 className="text-xl font-bold text-[#0F172A]">Access Denied</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Your account is either inactive or your role does not currently have authorisation to access the TCL Team Portal. Please contact your Team Owner or Tournament Administrator.
        </p>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
        >
          <LogOut className="w-4 h-4" /> Return to Sign In
        </button>
      </div>
    </div>
  );
}
