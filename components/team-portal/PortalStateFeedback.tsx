"use client";

import React from "react";
import { AlertCircle, Database, FileSpreadsheet, Info } from "lucide-react";

export function DataSourceBadge({
  source,
}: {
  source: "live" | "imported" | "empty";
}) {
  if (source === "live") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <Database className="w-3 h-3" /> TCL Match Data
      </span>
    );
  }
  if (source === "imported") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
        <FileSpreadsheet className="w-3 h-3" /> Imported Career
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
      <Info className="w-3 h-3" /> No Match Data Yet
    </span>
  );
}

export function PortalLoadingState({ label = "Loading team workspace..." }: { label?: string }) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-sm w-full text-center space-y-3 shadow-sm">
        <div className="w-8 h-8 border-2 border-slate-200 border-t-blue-600 rounded-full animate-spin mx-auto" />
        <p className="text-sm font-medium text-slate-600">{label}</p>
      </div>
    </div>
  );
}

export function PortalErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
      <div className="bg-white border border-red-200 rounded-2xl p-8 max-w-md w-full text-center space-y-4 shadow-sm">
        <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
        <div className="space-y-1">
          <h2 className="text-base font-bold text-[#0F172A]">Unable to Load Portal</h2>
          <p className="text-sm text-slate-600">{message}</p>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="px-4 py-2 rounded-xl bg-[#0F172A] text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
          >
            Try Again
          </button>
        )}
      </div>
    </div>
  );
}

export function EmptyAnalyticsCard({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/80 p-6 text-center space-y-1.5">
      <Info className="w-5 h-5 text-slate-400 mx-auto" />
      <p className="text-sm font-semibold text-[#0F172A]">{title}</p>
      <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
        {description}
      </p>
    </div>
  );
}
