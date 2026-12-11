"use client";

import { useState } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import { CheckCircle2, Save, ShieldAlert } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { TCL_NO_BALL_REASONS } from "@/lib/tclRules";
import type { TclNoBallReason, TclRuleConfig } from "@/types";

interface TclRulesSettingsCardProps {
  token: string;
  config: TclRuleConfig;
  onUpdated: (next: TclRuleConfig) => void;
}

export default function TclRulesSettingsCard({
  token,
  config,
  onUpdated,
}: TclRulesSettingsCardProps) {
  const [draft, setDraft] = useState<TclRuleConfig>(config);
  const [saving, setSaving] = useState(false);

  const confirmed = draft.confirmed_admin_rules ?? {
    free_hit_no_ball_reasons: ["front_foot", "running_line_violation", "third_bounce", "outside_pitch_area", "illegal_action", "dangerous_delivery", "other"],
    powerplay_applicable: null,
    min_overs_for_result: null,
    tie_breaker_procedure: null,
    running_line_interpretation: null,
    front_foot_rule_unchanged: true,
    behind_curtain_bye_no_run_policy: null,
  };

  const toggleFreeHitReason = (reasonId: TclNoBallReason) => {
    const current = confirmed.free_hit_no_ball_reasons ?? [];
    const nextList = current.includes(reasonId)
      ? current.filter((r) => r !== reasonId)
      : [...current, reasonId];
    setDraft({
      ...draft,
      confirmed_admin_rules: {
        ...confirmed,
        free_hit_no_ball_reasons: nextList,
      },
    });
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc("update_tcl_rule_config", {
        p_token: token,
        p_config: draft,
      });
      if (error || data?.error || !data?.config) {
        toast.error(data?.error || error?.message || "Failed to save TCL rules");
        return;
      }
      onUpdated(data.config as TclRuleConfig);
      toast.success("TCL Official Rulebook configuration saved!");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-surface-card border border-border rounded-2xl p-6 space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-display text-2xl tracking-wider text-gold">
            TCL OFFICIAL RULEBOOK (V1.0)
          </h2>
          <p className="text-xs text-txt-secondary mt-0.5">
            Active TCL playing conditions enforced centrally across Scoring Admin and Broadcast.
          </p>
        </div>
        <span className="px-3 py-1 rounded-full bg-gold/15 border border-gold/40 font-mono text-xs text-gold">
          {draft.format}
        </span>
      </div>

      {/* Fixed Rulebook Summary Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        {[
          ["Players / Team", `${draft.players_per_team} (7 wkts all out)`],
          ["Overs / Innings", `${draft.overs_per_innings} overs (${draft.legal_balls_per_over}b)`],
          ["Max / Bowler", `${draft.max_overs_per_bowler_per_match} overs / match`],
          ["LBW Rule", "Not Applicable (Disabled)"],
          ["Behind Curtain Bat", "1 run • No strike rotation"],
          ["Behind Curtain Bye", "Bye extras • Normal rotation"],
          ["Ball Bounces", "3rd+ bounce = No-Ball"],
          ["Outside Pitch / Line", "No-Ball (+1 penalty run)"],
        ].map(([k, v]) => (
          <div
            key={k}
            className="rounded-xl bg-surface-secondary/70 border border-border px-3 py-2.5"
          >
            <p className="text-[10px] uppercase text-txt-secondary">{k}</p>
            <p className="font-semibold text-txt-primary mt-0.5">{v}</p>
          </div>
        ))}
      </div>

      {/* Section 23: Rules Requiring Administrator Confirmation */}
      <div className="rounded-xl border border-amber-400 bg-amber-50 p-4 space-y-4">
        <div className="flex items-center gap-2 text-amber-800">
          <ShieldAlert size={16} />
          <h3 className="font-display text-lg tracking-wider">
            ADMIN-CONFIRMED PLAYING CONDITIONS (SECTION 23)
          </h3>
        </div>

        <div>
          <label className="block text-xs text-txt-secondary mb-2">
            No-Ball Categories Triggering a Free Hit (Next Delivery)
          </label>
          <div className="flex flex-wrap gap-2">
            {TCL_NO_BALL_REASONS.map((r) => {
              const checked = confirmed.free_hit_no_ball_reasons.includes(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => toggleFreeHitReason(r.id)}
                  className={clsx(
                    "px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors inline-flex items-center gap-1.5",
                    checked
                      ? "bg-gold/20 border-gold text-gold"
                      : "bg-surface-secondary border-border text-txt-secondary hover:text-txt-primary"
                  )}
                >
                  <CheckCircle2 size={12} className={checked ? "opacity-100" : "opacity-30"} />
                  {r.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-txt-secondary mb-1">Tie-Breaker Procedure</label>
            <input
              value={confirmed.tie_breaker_procedure ?? ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  confirmed_admin_rules: {
                    ...confirmed,
                    tie_breaker_procedure: e.target.value || null,
                  },
                })
              }
              placeholder="Pending confirmation (e.g. Super Over)"
              className="w-full px-3 py-2 rounded-lg bg-surface-secondary border border-border text-txt-primary"
            />
          </div>

          <div>
            <label className="block text-txt-secondary mb-1">
              Min Overs for Interrupted Match Result
            </label>
            <input
              type="number"
              min={1}
              max={6}
              value={confirmed.min_overs_for_result ?? ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  confirmed_admin_rules: {
                    ...confirmed,
                    min_overs_for_result: e.target.value ? Number(e.target.value) : null,
                  },
                })
              }
              placeholder="Pending confirmation"
              className="w-full px-3 py-2 rounded-lg bg-surface-secondary border border-border text-txt-primary font-mono"
            />
          </div>

          <div>
            <label className="block text-txt-secondary mb-1">Powerplay Applicable?</label>
            <select
              value={
                confirmed.powerplay_applicable === null
                  ? ""
                  : confirmed.powerplay_applicable
                    ? "yes"
                    : "no"
              }
              onChange={(e) =>
                setDraft({
                  ...draft,
                  confirmed_admin_rules: {
                    ...confirmed,
                    powerplay_applicable:
                      e.target.value === "" ? null : e.target.value === "yes",
                  },
                })
              }
              className="w-full px-3 py-2 rounded-lg bg-surface-secondary border border-border text-txt-primary"
            >
              <option value="">Pending Admin Confirmation</option>
              <option value="no">No Powerplay Restrictions</option>
              <option value="yes">Powerplay Enabled</option>
            </select>
          </div>

          <div>
            <label className="block text-txt-secondary mb-1">
              Front-Foot No-Ball Rule Unchanged?
            </label>
            <select
              value={
                confirmed.front_foot_rule_unchanged === null
                  ? ""
                  : confirmed.front_foot_rule_unchanged
                    ? "yes"
                    : "no"
              }
              onChange={(e) =>
                setDraft({
                  ...draft,
                  confirmed_admin_rules: {
                    ...confirmed,
                    front_foot_rule_unchanged:
                      e.target.value === "" ? null : e.target.value === "yes",
                  },
                })
              }
              className="w-full px-3 py-2 rounded-lg bg-surface-secondary border border-border text-txt-primary"
            >
              <option value="">Pending Confirmation</option>
              <option value="yes">Yes — Applies Unchanged</option>
              <option value="no">Modified by Organiser</option>
            </select>
          </div>

          <div>
            <label className="block text-txt-secondary mb-1">
              Bowler Running Line Interpretation
            </label>
            <input
              value={confirmed.running_line_interpretation ?? ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  confirmed_admin_rules: {
                    ...confirmed,
                    running_line_interpretation: e.target.value || null,
                  },
                })
              }
              placeholder="Pending confirmation"
              className="w-full px-3 py-2 rounded-lg bg-surface-secondary border border-border text-txt-primary"
            />
          </div>

          <div>
            <label className="block text-txt-secondary mb-1">
              Behind Curtain – Bye (When No Running Occurs)
            </label>
            <input
              value={confirmed.behind_curtain_bye_no_run_policy ?? ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  confirmed_admin_rules: {
                    ...confirmed,
                    behind_curtain_bye_no_run_policy: e.target.value || null,
                  },
                })
              }
              placeholder="Pending confirmation (default: completed runs)"
              className="w-full px-3 py-2 rounded-lg bg-surface-secondary border border-border text-txt-primary"
            />
          </div>
        </div>
      </div>

      <button
        type="button"
        disabled={saving}
        onClick={handleSave}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider"
      >
        <Save size={15} /> {saving ? "SAVING..." : "SAVE TCL RULEBOOK CONFIRMATIONS"}
      </button>
    </div>
  );
}
