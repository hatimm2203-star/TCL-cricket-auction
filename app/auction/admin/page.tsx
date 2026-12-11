"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSession, clearSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { useRealtime } from "@/lib/useRealtime";
import { formatPrice } from "@/lib/formatPrice";
import { PLAYER_ROLES } from "@/lib/constants";
import type { Player, Team, AuctionSettings, AuctionState, RoundConfig, RoundRoleFilter } from "@/types";
import {
  Plus, Pencil, Trash2, Shuffle, Upload, X, LogOut,
  Users, UserCircle, Settings, LayoutDashboard, Wallet, Gavel, ListOrdered,
  ArrowUp, ArrowDown, ArrowUpToLine, ArrowLeftRight, Pause, Play, RotateCcw,
  Download, CheckCircle2, Save, Sparkles, Activity,
} from "lucide-react";
import Image from "next/image";
import clsx from "clsx";
import { toast } from "sonner";
import StatusBadge from "@/components/StatusBadge";
import { PlayerPhoto, TeamLogo } from "@/components/AvatarMedia";
import RoundRoadmapBanner from "@/components/RoundRoadmapBanner";
import LiveBroadcastSecurityPanel from "@/components/LiveBroadcastSecurityPanel";
import CricHeroesImportModal from "@/components/CricHeroesImportModal";
import TeamActivityMonitorPanel from "@/components/TeamActivityMonitorPanel";
import {
  buildTeamSheetData,
  fetchSavedAuctionSnapshot,
  resolveTeamSheetSources,
  saveAuctionSnapshotToDb,
  type SavedAuctionSnapshot,
} from "@/lib/savedTeams";
import { useTeamSheetExport } from "@/lib/useTeamSheetExport";
import {
  DEFAULT_ROUND_CONFIGS,
  getEffectiveRoundConfigs,
  getRoundRemainingPlayers,
  getActiveRoundInfo,
  checkAuctionCompletionReady,
} from "@/lib/auctionRules";

type Tab = "players" | "teams" | "management" | "team_activity" | "settings" | "overview";

export default function AdminPage() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("players");
  const [players, setPlayers] = useState<Player[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [managementTeamId, setManagementTeamId] = useState<string>("");
  const [settings, setSettings] = useState<AuctionSettings | null>(null);
  const [auctionState, setAuctionState] = useState<AuctionState | null>(null);
  const [locked, setLocked] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<SavedAuctionSnapshot | null>(null);
  const [finishingAuction, setFinishingAuction] = useState(false);

  // Auth check
  useEffect(() => {
    const session = getSession();
    if (!session || session.role !== "admin" || !session.adminToken) {
      clearSession();
      router.push("/");
    }
  }, [router]);

  const fetchPlayers = useCallback(async () => {
    const { data } = await supabase.from("players").select("*").order("queue_order", { ascending: true, nullsFirst: false });
    if (data) setPlayers(data);
  }, []);

  const fetchTeams = useCallback(async () => {
    const { data } = await supabase.from("teams").select("*").order("name");
    if (data) setTeams(data);
  }, []);

  const fetchSettings = useCallback(async () => {
    const { data } = await supabase.from("auction_settings").select("*").eq("id", 1).single();
    if (data) setSettings(data);
  }, []);

  const fetchAuctionState = useCallback(async () => {
    const { data } = await supabase.from("auction_state").select("*").eq("id", 1).single();
    if (data) setAuctionState(data);
  }, []);

  const fetchLocked = useCallback(async () => {
    const { data } = await supabase.from("app_config").select("value").eq("key", "auction_locked").single();
    if (data) setLocked(data.value === "true");
  }, []);

  const fetchSavedSnapshot = useCallback(async () => {
    const snap = await fetchSavedAuctionSnapshot();
    setSavedSnapshot(snap);
  }, []);

  useEffect(() => {
    fetchPlayers();
    fetchTeams();
    fetchSettings();
    fetchAuctionState();
    fetchLocked();
    fetchSavedSnapshot();
  }, [fetchPlayers, fetchTeams, fetchSettings, fetchAuctionState, fetchLocked, fetchSavedSnapshot]);

  useRealtime("players", fetchPlayers);
  useRealtime("teams", fetchTeams);
  useRealtime("auction_settings", fetchSettings);
  useRealtime("auction_state", fetchAuctionState);

  // Keep queue, bids, budgets, and lock state synced even if Realtime misses an event
  useEffect(() => {
    const interval = setInterval(() => {
      fetchPlayers();
      fetchTeams();
      fetchAuctionState();
      fetchLocked();
      fetchSavedSnapshot();
    }, 3000);
    return () => clearInterval(interval);
  }, [fetchPlayers, fetchTeams, fetchAuctionState, fetchLocked, fetchSavedSnapshot]);

  const handleFinishAuctionAndSave = useCallback(async () => {
    if (finishingAuction) return;
    const check = checkAuctionCompletionReady(
      players,
      teams,
      settings?.min_players_per_team
    );
    const alreadyCompleted = auctionState?.status === "completed";

    if (!alreadyCompleted && !check.ready) {
      toast.error(check.message ?? "Cannot finish auction yet");
      return;
    }

    const promptText = alreadyCompleted
      ? "Re-save all final teams and auction sheets to the database?"
      : "Finish the auction now? This marks the auction COMPLETED and saves all team squads & photos for sheet export.";
    if (!confirm(promptText)) return;

    setFinishingAuction(true);
    try {
      if (!alreadyCompleted) {
        const { data, error } = await supabase.rpc("complete_auction");
        if (error || data?.error) {
          toast.error(data?.error || error?.message || "Failed to finish auction");
          return;
        }
      }

      const { snapshot, error: saveError } = await saveAuctionSnapshotToDb(
        teams,
        players,
        "completed"
      );
      if (saveError) {
        toast.error(`Auction completed, but failed to save team snapshot: ${saveError}`);
      } else if (snapshot) {
        setSavedSnapshot(snapshot);
        toast.success(
          alreadyCompleted
            ? "Saved team sheets updated!"
            : "Auction finished! Teams saved and ready for PDF export."
        );
      }

      await Promise.all([
        fetchAuctionState(),
        fetchPlayers(),
        fetchTeams(),
        fetchLocked(),
      ]);
    } finally {
      setFinishingAuction(false);
    }
  }, [
    finishingAuction,
    players,
    teams,
    settings?.min_players_per_team,
    auctionState?.status,
    fetchAuctionState,
    fetchPlayers,
    fetchTeams,
    fetchLocked,
  ]);

  const isEditingLocked = locked && auctionState?.status !== "paused";

  const handleQuickPause = async () => {
    const { error: stateErr } = await supabase
      .from("auction_state")
      .update({ status: "paused" })
      .eq("id", 1);
    if (stateErr) {
      toast.error(stateErr.message);
      return;
    }
    const { error: lockErr } = await supabase
      .from("app_config")
      .update({ value: "false" })
      .eq("key", "auction_locked");
    if (lockErr) {
      toast.error(lockErr.message);
      return;
    }
    toast.success("Auction paused — Admin editing unlocked (progress preserved)");
    fetchAuctionState();
    fetchLocked();
  };

  const handleQuickResume = async () => {
    const { error: stateErr } = await supabase
      .from("auction_state")
      .update({ status: "live" })
      .eq("id", 1);
    if (stateErr) {
      toast.error(stateErr.message);
      return;
    }
    const { error: lockErr } = await supabase
      .from("app_config")
      .update({ value: "true" })
      .eq("key", "auction_locked");
    if (lockErr) {
      toast.error(lockErr.message);
      return;
    }
    toast.success("Auction resumed and locked");
    fetchAuctionState();
    fetchLocked();
  };

const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: "players", label: "Players", icon: UserCircle },
  { id: "teams", label: "Teams", icon: Users },
  { id: "management", label: "Team Management", icon: Wallet },
  { id: "team_activity", label: "Team Portal & Live Activity", icon: Activity },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "overview", label: "Overview", icon: LayoutDashboard },
];

  return (
    <div className="min-h-screen relative z-10">
      {/* Header — Cricbuzz Emerald + White Tabs */}
      <header className="sticky top-0 z-40 bg-surface-card border-b border-border shadow-sm">
        <div className="bg-[#009270] text-white">
          <div className="max-w-7xl mx-auto px-6 py-3.5 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-4">
              <h1 className="font-display text-3xl text-white tracking-wider">TCL ALIRAJPUR</h1>
              <span className="text-emerald-100 text-xs font-mono uppercase tracking-wider">/ ADMIN</span>
              {auctionState?.status && (
                <span
                  className={clsx(
                    "px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase",
                    auctionState.status === "live"
                      ? "bg-white text-[#007e60] font-bold"
                      : auctionState.status === "paused"
                        ? "bg-amber-400 text-slate-950 font-bold"
                        : "bg-white/20 text-white"
                  )}
                >
                  {auctionState.status}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <Link
                href="/camera-studio"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#007e60] hover:bg-emerald-50 text-xs font-bold transition-colors"
              >
                Camera Studio
              </Link>
              {auctionState?.status === "live" && (
                <button
                  type="button"
                  onClick={handleQuickPause}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors"
                >
                  <Pause size={14} /> Pause & Unlock Admin
                </button>
              )}
              {auctionState?.status === "paused" && (
                <button
                  type="button"
                  onClick={handleQuickResume}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-semibold transition-colors"
                >
                  <Play size={14} /> Resume Auction
                </button>
              )}
              <button
                onClick={() => { clearSession(); router.push("/"); }}
                className="flex items-center gap-2 text-emerald-50 hover:text-white transition-colors text-sm"
              >
                <LogOut size={16} /> Exit
              </button>
            </div>
          </div>
        </div>
        {/* Tabs */}
        <div className="max-w-7xl mx-auto px-6 flex gap-1 bg-surface-card">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={clsx(
                "flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors",
                tab === t.id
                  ? "border-gold text-gold"
                  : "border-transparent text-txt-secondary hover:text-txt-primary"
              )}
            >
              <t.icon size={16} />
              {t.label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {auctionState?.status === "paused" && (
          <div className="mb-6 flex items-center justify-between gap-4 flex-wrap rounded-xl border border-amber-400 bg-amber-50 px-4 py-3 text-sm">
            <p className="text-amber-950">
              <span className="font-semibold">Auction Paused (Progress Saved):</span>{" "}
              Admin player and team editing is unlocked. Click{" "}
              <span className="font-semibold">Resume Auction</span> when ready to continue bidding.
            </p>
            <button
              type="button"
              onClick={handleQuickResume}
              className="px-3.5 py-1.5 rounded-lg bg-accent-green hover:bg-accent-green/80 text-white font-display tracking-wider text-xs"
            >
              RESUME AUCTION
            </button>
          </div>
        )}

        {tab === "players" && (
          <PlayersTab
            players={players}
            teams={teams}
            settings={settings}
            locked={isEditingLocked}
            onRefresh={fetchPlayers}
          />
        )}
       
        {tab === "teams" && (
          <TeamsTab
            teams={teams}
            players={players}
            settings={settings}
            auctionState={auctionState}
            savedSnapshot={savedSnapshot}
            finishingAuction={finishingAuction}
            onFinishAuction={handleFinishAuctionAndSave}
            locked={isEditingLocked}
            onRefresh={fetchTeams}
          />
        )}
        
        {tab === "management" && (
          <TeamManagementTab
            players={players}
            teams={teams}
            settings={settings}
            auctionState={auctionState}
            savedSnapshot={savedSnapshot}
            selectedTeamId={managementTeamId}
            onSelectTeam={setManagementTeamId}
            onRefresh={() => {
              fetchPlayers();
              fetchTeams();
              fetchAuctionState();
            }}
          />
        )}

        {tab === "team_activity" && (
          <TeamActivityMonitorPanel teams={teams} />
        )}

        {tab === "settings" && (
          <SettingsTab
            settings={settings}
            auctionState={auctionState}
            locked={locked}
            teams={teams}
            players={players}
            finishingAuction={finishingAuction}
            onFinishAuction={handleFinishAuctionAndSave}
            onRefresh={() => { fetchSettings(); fetchAuctionState(); fetchLocked(); fetchPlayers(); fetchTeams(); fetchSavedSnapshot(); }}
          />
        )}
        {tab === "overview" && (
          <OverviewTab
            players={players}
            teams={teams}
            auctionState={auctionState}
            savedSnapshot={savedSnapshot}
          />
        )}
      </main>
    </div>
  );
}


// ─── Players Tab ────────────────────────────────────────────────────────────
function PlayersTab({
  players, teams, settings, locked, onRefresh,
}: {
  players: Player[];
  teams: Team[];
  settings: AuctionSettings | null;
  locked: boolean;
  onRefresh: () => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [editPlayer, setEditPlayer] = useState<Player | null>(null);
  const [search, setSearch] = useState("");
  const [roundFilter, setRoundFilter] = useState<number | "all">("all");
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [showCricHeroesImport, setShowCricHeroesImport] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [shuffling, setShuffling] = useState(false);

  const roundCounts = [1, 2, 3, 4].map((r) => ({
    round: r,
    count: players.filter((p) => (p.auction_round ?? 1) === r).length,
  }));

  const filtered = players.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase());
    const matchesRound = roundFilter === "all" || (p.auction_round ?? 1) === roundFilter;
    return matchesSearch && matchesRound;
  });

  const handleRoundChange = async (player: Player, newRound: number) => {
    const { error } = await supabase
      .from("players")
      .update({ auction_round: newRound })
      .eq("id", player.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`${player.name} moved to Round ${newRound}`);
    onRefresh();
  };

  const handleRequeueInPlayersTab = async (player: Player) => {
    const { error } = await supabase
      .from("players")
      .update({ main_auction_done: false })
      .eq("id", player.id)
      .eq("status", "unsold");
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`${player.name} re-queued into Round ${player.auction_round ?? 1}`);
    onRefresh();
  };

  const teamMap = new Map(teams.map((t) => [t.id, t]));

  const handleDelete = async (player: Player) => {
    if (player.status !== "unsold") return;
    if (!confirm(`Delete ${player.name}?`)) return;
    await supabase.from("players").delete().eq("id", player.id);
    toast.success("Player deleted");
    onRefresh();
  };

  const handleRandomize = async () => {
    if (shuffling) return;
    setShuffling(true);
    try {
      const { data, error } = await supabase.rpc("randomize_tcl_queue");
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to randomize queue");
        return;
      }
      toast.success(
        data?.mode === "tcl_4_rounds"
          ? `Assigned & shuffled ${data.shuffled} players into Rounds 1–4`
          : `Shuffled ${data?.shuffled ?? 0} players in the active round`
      );
      onRefresh();
    } finally {
      setShuffling(false);
    }
  };

  const handleCsvImport = async () => {
    const lines = csvText.trim().split("\n").filter(Boolean);
    const { data: maxRow } = await supabase
      .from("players")
      .select("queue_order")
      .order("queue_order", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    let nextOrder = (maxRow?.queue_order ?? 0) + 1;
    let imported = 0;
    for (const line of lines) {
      const [name, role, basePriceStr, country] = line.split(",").map((s) => s.trim());
      if (!name) continue;
      const validRole = PLAYER_ROLES.includes(role as typeof PLAYER_ROLES[number]) ? role : "Batsman";
      const basePrice = parseInt(basePriceStr) || settings?.default_base_price || 100000;
      await supabase.from("players").insert({
        name,
        role: validRole,
        base_price: basePrice,
        country: country || null,
        queue_order: nextOrder++,
      });
      imported++;
    }
    toast.success(`Imported ${imported} players`);
    setCsvText("");
    setShowCsvImport(false);
    onRefresh();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-2xl tracking-wider">PLAYERS</h2>
          <span className="text-txt-secondary text-sm">({players.length})</span>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <input
            type="text"
            placeholder="Search players..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm text-txt-primary placeholder:text-txt-secondary/50 focus:outline-none focus:border-gold"
          />
          <button onClick={handleRandomize} disabled={shuffling} className="flex items-center gap-2 px-4 py-2 border border-border rounded-lg text-sm hover:border-gold hover:text-gold transition-colors disabled:opacity-50">
            <Shuffle size={14} /> {shuffling ? "Shuffling..." : "Randomize Queue"}
          </button>
          <button onClick={() => setShowCsvImport(!showCsvImport)} className="flex items-center gap-2 px-4 py-2 border border-border rounded-lg text-sm hover:border-gold hover:text-gold transition-colors">
            <Upload size={14} /> CSV Import
          </button>
          <button
            type="button"
            onClick={() => setShowCricHeroesImport(true)}
            className="flex items-center gap-2 px-4 py-2 border border-accent-green/50 text-accent-green rounded-lg text-sm hover:bg-accent-green/10 transition-colors"
          >
            <Sparkles size={14} /> CricHeroes Import
          </button>
          {!locked && (
            <button
              onClick={() => { setEditPlayer(null); setShowForm(true); }}
              className="flex items-center gap-2 px-4 py-2 bg-gold hover:bg-gold-dim text-surface-primary rounded-lg text-sm font-medium transition-colors"
            >
              <Plus size={14} /> Add Player
            </button>
          )}
        </div>
      </div>

      {showCsvImport && (
        <div className="mb-6 p-4 bg-surface-card border border-border rounded-xl">
          <p className="text-sm text-txt-secondary mb-2">Paste CSV: Name, Role, Base Price, Country (one per line)</p>
          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={5}
            className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm text-txt-primary font-mono focus:outline-none focus:border-gold"
            placeholder="Virat Kohli, Batsman, 200000, India"
          />
          <div className="flex gap-3 mt-3">
            <button onClick={handleCsvImport} disabled={!csvText.trim()} className="px-4 py-2 bg-gold hover:bg-gold-dim text-surface-primary rounded-lg text-sm disabled:opacity-50">Import</button>
            <button onClick={() => setShowCsvImport(false)} className="px-4 py-2 border border-border rounded-lg text-sm text-txt-secondary hover:text-txt-primary">Cancel</button>
          </div>
        </div>
      )}

      {/* Round Filter & Counts */}
      <div className="flex items-center gap-2 flex-wrap mb-4">
        <button
          type="button"
          onClick={() => setRoundFilter("all")}
          className={clsx(
            "px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors",
            roundFilter === "all"
              ? "border-gold bg-gold/15 text-gold"
              : "border-border text-txt-secondary hover:text-txt-primary"
          )}
        >
          All ({players.length})
        </button>
        {roundCounts.map((rc) => (
          <button
            key={rc.round}
            type="button"
            onClick={() => setRoundFilter(rc.round)}
            className={clsx(
              "px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors",
              roundFilter === rc.round
                ? "border-gold bg-gold/15 text-gold"
                : "border-border text-txt-secondary hover:text-txt-primary"
            )}
          >
            Round {rc.round} ({rc.count})
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-txt-secondary text-left">
              <th className="pb-3 pr-4">#</th>
              <th className="pb-3 pr-4">Round</th>
              <th className="pb-3 pr-4">Name</th>
              <th className="pb-3 pr-4">Role</th>
              <th className="pb-3 pr-4">Base Price</th>
              <th className="pb-3 pr-4">Status</th>
              <th className="pb-3 pr-4">Sold To</th>
              <th className="pb-3 pr-4">Sold Price</th>
              <th className="pb-3 pr-4">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((player, i) => (
              <tr key={player.id} className="border-b border-border/50 hover:bg-surface-secondary/50">
                <td className="py-3 pr-4 text-txt-secondary">{player.queue_order ?? i + 1}</td>
                <td className="py-3 pr-4">
                  {player.status === "unsold" && !locked ? (
                    <select
                      value={player.auction_round ?? 1}
                      onChange={(e) => handleRoundChange(player, Number(e.target.value))}
                      className="px-2 py-1 rounded-md text-xs font-mono bg-surface-secondary border border-border text-gold focus:outline-none focus:border-gold"
                    >
                      <option value={1}>R1</option>
                      <option value={2}>R2</option>
                      <option value={3}>R3</option>
                      <option value={4}>R4</option>
                    </select>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-surface-secondary text-gold">
                      R{player.auction_round ?? "—"}
                    </span>
                  )}
                </td>
                <td className="py-3 pr-4">
                  <div className="flex items-center gap-2.5">
                    <PlayerPhoto
                      src={player.photo_url}
                      alt={player.name}
                      className="w-8 h-8 rounded-md border border-border shrink-0"
                      iconSize={16}
                    />
                    <span className="font-medium">{player.name}</span>
                  </div>
                </td>
                <td className="py-3 pr-4 text-txt-secondary">{player.role}</td>
                <td className="py-3 pr-4 font-mono text-gold">{formatPrice(player.base_price)}</td>
                <td className="py-3 pr-4"><StatusBadge status={player.status} /></td>
                <td className="py-3 pr-4 text-txt-secondary">
                  {player.sold_to ? teamMap.get(player.sold_to)?.name ?? "—" : "—"}
                </td>
                <td className="py-3 pr-4 font-mono">
                  {player.sold_price ? formatPrice(player.sold_price) : "—"}
                </td>
                <td className="py-3 pr-4">
                  {player.status === "unsold" && !locked && (
                    <div className="flex items-center gap-2">
                      {Boolean(player.main_auction_done) && (
                        <button
                          type="button"
                          onClick={() => handleRequeueInPlayersTab(player)}
                          title="Re-queue into this round"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-gold/40 text-[11px] text-gold hover:bg-gold/10 transition-colors"
                        >
                          <RotateCcw size={11} /> Re-queue
                        </button>
                      )}
                      <button onClick={() => { setEditPlayer(player); setShowForm(true); }} className="p-1.5 hover:text-gold transition-colors"><Pencil size={14} /></button>
                      <button onClick={() => handleDelete(player)} className="p-1.5 hover:text-accent-red transition-colors"><Trash2 size={14} /></button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Player Form Slide-in */}
      {showForm && (
        <PlayerForm
          player={editPlayer}
          defaultBasePrice={settings?.default_base_price ?? 100000}
          onClose={() => { setShowForm(false); setEditPlayer(null); }}
          onSaved={() => { setShowForm(false); setEditPlayer(null); onRefresh(); }}
        />
      )}

      {showCricHeroesImport && (
        <CricHeroesImportModal
          existingPlayers={players}
          defaultBasePrice={settings?.default_base_price ?? 100000}
          onClose={() => setShowCricHeroesImport(false)}
          onImported={() => onRefresh()}
        />
      )}
    </div>
  );
}

// ─── Player Form ────────────────────────────────────────────────────────────
function PlayerForm({
  player, defaultBasePrice, onClose, onSaved,
}: {
  player: Player | null;
  defaultBasePrice: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(player?.name ?? "");
  const [role, setRole] = useState(player?.role ?? "Batsman");
  const [auctionRound, setAuctionRound] = useState<number>(
    player?.auction_round ??
      (player?.role === "Bowler" ? 2 : player?.role === "All-rounder" ? 4 : 1)
  );
  const [basePrice, setBasePrice] = useState(player?.base_price ?? defaultBasePrice);
  const [photoUrl, setPhotoUrl] = useState(player?.photo_url ?? "");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState(player?.photo_url ?? "");
  const [country, setCountry] = useState(player?.country ?? "");
  const [battingStyle, setBattingStyle] = useState(player?.batting_style ?? "");
  const [bowlingStyle, setBowlingStyle] = useState(player?.bowling_style ?? "");
  const STAT_FIELDS = [
    ["matches", "Matches"], ["runs", "Runs"], ["batting_average", "Batting Average"],
    ["strike_rate", "Strike Rate"], ["highest_score", "Highest Score"],
    ["fifties", "50s"], ["hundreds", "100s"], ["wickets", "Wickets"],
    ["bowling_average", "Bowling Average"], ["economy", "Economy"],
    ["best_bowling", "Best Bowling"], ["catches", "Catches"], ["run_outs", "Run Outs"],
  ] as const;
  const [stats, setStats] = useState<Record<string, string>>(() =>
    Object.fromEntries(STAT_FIELDS.map(([key]) => [key, String(player?.stats?.[key] ?? "")]))
  );
  const [showCricHeroesFill, setShowCricHeroesFill] = useState(false);
  const [saving, setSaving] = useState(false);
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);

    let finalPhotoUrl = photoUrl.trim();

    if (photoFile) {
      const fileExt = photoFile.name.split(".").pop() || "png";
      const filePath = `${player?.id ?? crypto.randomUUID()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("tcl player photos")
        .upload(filePath, photoFile, { upsert: true });

      if (uploadError) {
        toast.error(`Photo upload failed: ${uploadError.message}`);
        setSaving(false);
        return;
      }

      const { data } = supabase.storage
        .from("tcl player photos")
        .getPublicUrl(filePath);

      finalPhotoUrl = `${data.publicUrl}?v=${Date.now()}`;
    }

    const payload = {
      name: name.trim(),
      role,
      auction_round: auctionRound,
      base_price: basePrice,
      photo_url: finalPhotoUrl || null,
      country: country || null,
      batting_style: battingStyle || null,
      bowling_style: bowlingStyle || null,
      stats: Object.fromEntries(
        Object.entries(stats).filter(([, value]) => value.trim() !== "")
      ),
    };

    try {
      if (player) {
        const { error } = await supabase.from("players").update(payload).eq("id", player.id);
        if (error) {
          toast.error(error.message);
          return;
        }
        toast.success("Player updated");
      } else {
        const { data: maxRow } = await supabase
          .from("players")
          .select("queue_order")
          .order("queue_order", { ascending: false, nullsFirst: false })
          .limit(1)
          .maybeSingle();
        const nextOrder = (maxRow?.queue_order ?? 0) + 1;
        const { error } = await supabase
          .from("players")
          .insert({ ...payload, queue_order: nextOrder });
        if (error) {
          toast.error(error.message);
          return;
        }
        toast.success("Player added");
      }
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div
        className="w-full max-w-md bg-surface-card border-l border-border h-full overflow-y-auto p-8 animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-8">
          <h3 className="font-display text-2xl tracking-wider">{player ? "EDIT" : "ADD"} PLAYER</h3>
          <button onClick={onClose} className="text-txt-secondary hover:text-txt-primary"><X size={20} /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
         <Field label="Name *">
  <input value={name} onChange={(e) => setName(e.target.value)} required className="form-input" />
</Field>

<Field label="Role">
  <select
    value={role}
    onChange={(e) => {
      const nextRole = e.target.value as Player["role"];
      setRole(nextRole);
      if (!player) {
        setAuctionRound(
          nextRole === "Bowler" ? 2 : nextRole === "All-rounder" ? 4 : 1
        );
      }
    }}
    className="form-input"
  >
    {PLAYER_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
  </select>
</Field>
          <Field label="Auction Round (1–4)">
            <select
              value={auctionRound}
              onChange={(e) => setAuctionRound(Number(e.target.value))}
              className="form-input font-mono"
            >
              <option value={1}>Round 1</option>
              <option value={2}>Round 2</option>
              <option value={3}>Round 3</option>
              <option value={4}>Round 4</option>
            </select>
          </Field>
          <Field label="Base Price">
            <input type="number" value={basePrice} onChange={(e) => setBasePrice(Number(e.target.value))} min={0} step={1} className="form-input font-mono" />
          </Field>
          <Field label="Player Photo">
            <div className="space-y-3">
              {photoPreview && (
                <div className="flex items-center gap-3">
                  <PlayerPhoto
                    src={photoPreview}
                    alt={name || "Player preview"}
                    className="w-20 h-20 rounded-lg border border-border shrink-0"
                    iconSize={28}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoFile(null);
                      setPhotoUrl("");
                      setPhotoPreview("");
                    }}
                    className="px-3 py-1.5 text-xs border border-border rounded-lg text-txt-secondary hover:text-accent-red hover:border-accent-red transition-colors"
                  >
                    Clear Photo
                  </button>
                </div>
              )}
              <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-surface-secondary border border-gold/50 text-gold hover:bg-gold/10 rounded-lg text-sm font-medium cursor-pointer transition-colors">
                <Upload size={16} />
                <span>{photoFile ? "Change Selected Photo" : "Upload Player Photo"}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setPhotoFile(file);
                      setPhotoPreview(URL.createObjectURL(file));
                    }
                  }}
                  className="hidden"
                />
              </label>
              {photoFile && (
                <p className="text-xs text-txt-secondary truncate">
                  Selected: {photoFile.name}
                </p>
              )}
              <div>
                <p className="text-xs text-txt-secondary mb-1">Or paste Photo URL (supports Google Drive links)</p>
                <input
                  value={photoUrl}
                  onChange={(e) => {
                    const nextUrl = e.target.value;
                    setPhotoFile(null);
                    setPhotoUrl(nextUrl);
                    setPhotoPreview(nextUrl);
                  }}
                  placeholder="https://..."
                  className="form-input"
                />
              </div>
            </div>
          </Field>
          <Field label="Country">
            <input value={country} onChange={(e) => setCountry(e.target.value)} className="form-input" />
          </Field>
          <Field label="Batting Style">
            <input value={battingStyle} onChange={(e) => setBattingStyle(e.target.value)} placeholder="Right-hand bat" className="form-input" />
          </Field>
          <Field label="Bowling Style">
            <input value={bowlingStyle} onChange={(e) => setBowlingStyle(e.target.value)} placeholder="Right-arm fast" className="form-input" />
          </Field>

          <div className="border-t border-border pt-4">
            <div className="flex items-center justify-between gap-2 mb-1">
              <h4 className="font-display text-lg tracking-wider">PLAYER STATISTICS</h4>
              <button
                type="button"
                onClick={() => setShowCricHeroesFill(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-accent-green/50 text-accent-green hover:bg-accent-green/10 text-xs font-medium transition-colors"
              >
                <Sparkles size={12} /> Import from CricHeroes
              </button>
            </div>
            <p className="text-xs text-txt-secondary mb-3">Fill in the statistics you have. Leave unavailable fields blank; blank values won&apos;t appear during the auction.</p>
            <div className="grid grid-cols-2 gap-3">
              {STAT_FIELDS.map(([key, label]) => (
                <Field key={key} label={label}>
                  <input
                    value={stats[key]}
                    onChange={(e) => setStats((current) => ({ ...current, [key]: e.target.value }))}
                    placeholder="—"
                    className="form-input"
                  />
                </Field>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="w-full py-3 bg-gold hover:bg-gold-dim text-surface-primary font-display text-lg tracking-wider rounded-lg transition-colors disabled:opacity-50"
          >
            {saving ? "SAVING..." : player ? "UPDATE PLAYER" : "ADD PLAYER"}
          </button>
        </form>
      </div>

      {showCricHeroesFill && (
        <CricHeroesImportModal
          existingPlayers={player ? [player] : []}
          targetPlayer={player}
          defaultBasePrice={defaultBasePrice}
          onClose={() => setShowCricHeroesFill(false)}
          onImported={() => {}}
          onFillSingleForm={(parsed) => {
            if (!name.trim() && parsed.name) setName(parsed.name);
            if (parsed.role && !player) setRole(parsed.role);
            if (parsed.batting_style) setBattingStyle(parsed.batting_style);
            if (parsed.bowling_style) setBowlingStyle(parsed.bowling_style);
            if (parsed.photo_url && !photoUrl.trim()) {
              setPhotoUrl(parsed.photo_url);
              setPhotoPreview(parsed.photo_url);
            }
            setStats((prev) => ({
              ...prev,
              ...Object.fromEntries(
                Object.entries(parsed.stats).filter(([, v]) => Boolean(v))
              ),
            }));
          }}
        />
      )}

      <style jsx>{`
        .form-input {
          width: 100%;
          padding: 0.625rem 0.75rem;
          background: var(--bg-secondary);
          border: 1px solid var(--border);
          border-radius: 0.5rem;
          color: var(--text-primary);
          font-size: 0.875rem;
        }
        .form-input:focus {
          outline: none;
          border-color: var(--gold);
        }
      `}</style>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm text-txt-secondary mb-1.5">{label}</label>
      {children}
    </div>
  );
}

// ─── Teams Tab ──────────────────────────────────────────────────────────────
function TeamsTab({
  teams,
  players,
  settings,
  auctionState,
  savedSnapshot,
  finishingAuction,
  onFinishAuction,
  locked,
  onRefresh,
}: {
  teams: Team[];
  players: Player[];
  settings: AuctionSettings | null;
  auctionState: AuctionState | null;
  savedSnapshot: SavedAuctionSnapshot | null;
  finishingAuction: boolean;
  onFinishAuction: () => void;
  locked: boolean;
  onRefresh: () => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [editTeam, setEditTeam] = useState<Team | null>(null);
  const {
    downloadingTeamId,
    downloadingAll,
    isExporting,
    exportTeamSheet,
    exportAllTeamSheets,
  } = useTeamSheetExport(savedSnapshot?.savedAt);

  const handleDelete = async (team: Team) => {
    if (!confirm(`Delete ${team.name}?`)) return;
    await supabase.from("teams").delete().eq("id", team.id);
    toast.success("Team deleted");
    onRefresh();
  };

  const squadCounts = new Map<string, number>();
  players.forEach((p) => {
    if (p.sold_to) {
      squadCounts.set(p.sold_to, (squadCounts.get(p.sold_to) ?? 0) + 1);
    }
  });

  const teamSheets = resolveTeamSheetSources(teams, players, savedSnapshot);
  const teamSheetMap = new Map(teamSheets.map((sheet, idx) => [sheet.id, { sheet, idx }]));
  const completionCheck = checkAuctionCompletionReady(
    players,
    teams,
    settings?.min_players_per_team
  );
  const isCompleted = auctionState?.status === "completed";

  return (
    <div>
      <div className="flex items-center justify-between gap-4 flex-wrap mb-6">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-2xl tracking-wider">TEAMS</h2>
          <span className="text-txt-secondary text-sm">({teams.length})</span>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            disabled={isExporting || teamSheets.length === 0}
            onClick={() => exportAllTeamSheets(teamSheets)}
            className="flex items-center gap-2 px-4 py-2 bg-surface-card border border-gold/50 text-gold hover:bg-gold/10 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download size={14} />
            {downloadingAll ? "Exporting PDF..." : "Export All Sheets (PDF)"}
          </button>
          {!locked && (
            <button
              onClick={() => { setEditTeam(null); setShowForm(true); }}
              className="flex items-center gap-2 px-4 py-2 bg-gold hover:bg-gold-dim text-surface-primary rounded-lg text-sm font-medium transition-colors"
            >
              <Plus size={14} /> Add Team
            </button>
          )}
        </div>
      </div>

      {/* Finish Auction & Save Teams Card */}
      <div
        className={clsx(
          "mb-6 p-5 rounded-xl border flex items-center justify-between gap-4 flex-wrap",
          isCompleted
            ? "bg-accent-green/10 border-accent-green/40"
            : "bg-surface-card border-gold/30"
        )}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CheckCircle2
              size={18}
              className={isCompleted ? "text-accent-green" : "text-gold"}
            />
            <h3 className="font-display text-lg tracking-wider text-txt-primary">
              {isCompleted
                ? "AUCTION FINISHED — TEAMS SAVED"
                : "FINISH AUCTION & SAVE TEAMS"}
            </h3>
          </div>
          <p className="text-xs text-txt-secondary">
            {isCompleted
              ? savedSnapshot?.savedAt
                ? `Final team squads and photos saved on ${new Date(savedSnapshot.savedAt).toLocaleString("en-IN")}. Every team can download all PDF sheets.`
                : "Auction marked completed. Save final teams snapshot so PDF sheets remain archived."
              : completionCheck.ready
                ? "All players are sold and every team meets squad requirements. Finish the auction to lock and save all team sheets."
                : completionCheck.message ?? "Complete all player sales before finishing the auction."}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            disabled={finishingAuction || (!isCompleted && !completionCheck.ready)}
            onClick={onFinishAuction}
            title={!isCompleted ? (completionCheck.message ?? undefined) : undefined}
            className={clsx(
              "inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-display tracking-wider transition-colors disabled:opacity-40 disabled:cursor-not-allowed",
              isCompleted
                ? "border border-accent-green/50 bg-accent-green/20 text-accent-green hover:bg-accent-green/30"
                : "bg-accent-blue hover:bg-accent-blue/85 text-white"
            )}
          >
            <Save size={15} />
            {finishingAuction
              ? "SAVING TEAMS..."
              : isCompleted
                ? "RE-SAVE TEAMS SNAPSHOT"
                : "FINISH AUCTION & SAVE TEAMS"}
          </button>
        </div>
      </div>

      <div className="grid gap-4">
        {teams.map((team) => {
          const entry = teamSheetMap.get(team.id);
          const isThisDownloading = downloadingTeamId === team.id;

          return (
            <div key={team.id} className="flex items-center gap-4 p-4 bg-surface-card border border-border rounded-xl flex-wrap sm:flex-nowrap">
              <div className="w-2 h-12 rounded-full shrink-0" style={{ backgroundColor: team.primary_color }} />
              <TeamLogo src={team.logo_url} name={team.name} color={team.primary_color} size="md" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 mb-1">
                  <h3 className="font-medium truncate">{team.name}</h3>
                  {team.captain_name && <span className="text-xs text-txt-secondary">Captain: {team.captain_name}</span>}
                </div>
                <div className="flex items-center gap-4 text-sm text-txt-secondary">
                  <span className="font-mono">{formatPrice(team.budget_remaining)} / {formatPrice(team.budget)}</span>
                  <span>{entry?.sheet.players.length ?? squadCounts.get(team.id) ?? 0} players</span>
                  <span className="font-mono text-xs">Pass: {team.passcode.replace(/./g, "•")}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {entry && (
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => exportTeamSheet(entry.sheet, entry.idx, teamSheets.length)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs text-txt-secondary hover:border-gold hover:text-gold transition-colors disabled:opacity-50"
                    title="Download PDF auction sheet with logo and player photos"
                  >
                    <Download size={13} />
                    {isThisDownloading ? "PDF..." : "Sheet PDF"}
                  </button>
                )}
                {!locked && (
                  <>
                    <button onClick={() => { setEditTeam(team); setShowForm(true); }} className="p-2 hover:text-gold transition-colors" title="Edit team"><Pencil size={14} /></button>
                    {(squadCounts.get(team.id) ?? 0) === 0 && (
                      <button onClick={() => handleDelete(team)} className="p-2 hover:text-accent-red transition-colors" title="Delete team"><Trash2 size={14} /></button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {showForm && (
        <TeamForm
          team={editTeam}
          defaultBudget={settings?.default_team_budget ?? 1000000}
          onClose={() => { setShowForm(false); setEditTeam(null); }}
          onSaved={() => { setShowForm(false); setEditTeam(null); onRefresh(); }}
        />
      )}
    </div>
  );
}

// ─── Team Form ──────────────────────────────────────────────────────────────
function TeamForm({
  team, defaultBudget, onClose, onSaved,
}: {
  team: Team | null;
  defaultBudget: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(team?.name ?? "");
  const [color, setColor] = useState(team?.primary_color ?? "#f0b429");
  const [budget, setBudget] = useState(team?.budget ?? defaultBudget);
  const [captain, setCaptain] = useState(team?.captain_name ?? "");
  const [passcode, setPasscode] = useState(team?.passcode ?? "");
  const [saving, setSaving] = useState(false);
  const [logoUrl] = useState(team?.logo_url ?? "");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState(team?.logo_url ?? "");
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !passcode.trim()) return;
    setSaving(true);
    let finalLogoUrl = logoUrl;

if (logoFile) {
  const fileExt = logoFile.name.split(".").pop() || "png";
  const filePath = `${team?.id ?? crypto.randomUUID()}.${fileExt}`;

  const { error: uploadError } = await supabase.storage
    .from("team logo")
    .upload(filePath, logoFile, { upsert: true });

  if (uploadError) {
    toast.error(`Logo upload failed: ${uploadError.message}`);
    setSaving(false);
    return;
  }

  const { data } = supabase.storage
    .from("team logo")
    .getPublicUrl(filePath);

  finalLogoUrl = `${data.publicUrl}?v=${Date.now()}`;
}

    const payload = {
      name: name.trim(),
      primary_color: color,
      budget,
      budget_remaining: team ? team.budget_remaining + (budget - team.budget) : budget,
      captain_name: captain || null,
      passcode: passcode.trim(),
      logo_url: finalLogoUrl || null,
    };

   try {
  if (team) {
    const { data, error } = await supabase
      .from("teams")
      .update(payload)
      .eq("id", team.id)
      .select();

    if (error) {
      throw error;
    }

    if (!data || data.length === 0) {
      throw new Error("No team was updated. Check database permissions.");
    }

    toast.success("Team updated successfully");
  } else {
    const { data, error } = await supabase
      .from("teams")
      .insert(payload)
      .select();

    if (error) {
      throw error;
    }

    if (!data || data.length === 0) {
      throw new Error("Team was not added.");
    }

    toast.success("Team added successfully");
  }

  onSaved();
  onClose();

} catch (error: unknown) {
  console.error("Team save error:", error);

  const message =
    error instanceof Error
      ? error.message
      : "Failed to save team";

  toast.error(message);
} finally {
  setSaving(false);
}
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div className="w-full max-w-md bg-surface-card border-l border-border h-full overflow-y-auto p-8 animate-slide-up" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-8">
          <h3 className="font-display text-2xl tracking-wider">{team ? "EDIT" : "ADD"} TEAM</h3>
          <button onClick={onClose} className="text-txt-secondary hover:text-txt-primary"><X size={20} /></button>
        </div>

      <form onSubmit={handleSubmit} className="space-y-5">
  <Field label="Team Logo">
    <div className="space-y-3">
      {logoPreview && (
        <Image
          src={logoPreview}
          alt="Team logo preview"
          width={80}
          height={80}
          unoptimized
          className="w-20 h-20 object-contain rounded-lg bg-surface-secondary p-2"
        />
      )}
      <input
        type="file"
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            setLogoFile(file);
            setLogoPreview(URL.createObjectURL(file));
          }
        }}
        className="w-full text-sm text-txt-secondary"
      />
    </div>
  </Field>
        
          <Field label="Team Name *">
             <input value={name} onChange={(e) => setName(e.target.value)} required className="w-full px-3 py-2.5 bg-surface-secondary border border-border rounded-lg text-txt-primary text-sm focus:outline-none focus:border-gold" />
          </Field>
          <Field label="Primary Color">
            <div className="flex items-center gap-3">
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="w-10 h-10 rounded-lg cursor-pointer border-0 bg-transparent" />
              <span className="text-sm font-mono text-txt-secondary">{color}</span>
            </div>
          </Field>
          <Field label="Budget">
            <input type="number" value={budget} onChange={(e) => setBudget(Number(e.target.value))} min={0} step={1} className="w-full px-3 py-2.5 bg-surface-secondary border border-border rounded-lg text-txt-primary text-sm font-mono focus:outline-none focus:border-gold" />
          </Field>
          <Field label="Captain Name">
            <input value={captain} onChange={(e) => setCaptain(e.target.value)} className="w-full px-3 py-2.5 bg-surface-secondary border border-border rounded-lg text-txt-primary text-sm focus:outline-none focus:border-gold" />
          </Field>
          <Field label="Passcode *">
            <input value={passcode} onChange={(e) => setPasscode(e.target.value)} required className="w-full px-3 py-2.5 bg-surface-secondary border border-border rounded-lg text-txt-primary text-sm font-mono focus:outline-none focus:border-gold" />
          </Field>

          <button type="submit" disabled={saving || !name.trim() || !passcode.trim()} className="w-full py-3 bg-gold hover:bg-gold-dim text-surface-primary font-display text-lg tracking-wider rounded-lg transition-colors disabled:opacity-50">
            {saving ? "SAVING..." : team ? "UPDATE TEAM" : "ADD TEAM"}
          </button>
        </form>
      </div>
    </div>
  );
}

// ─── Settings Tab ───────────────────────────────────────────────────────────
function SettingsTab({
  settings,
  auctionState,
  locked,
  teams,
  players,
  finishingAuction,
  onFinishAuction,
  onRefresh,
}: {
  settings: AuctionSettings | null;
  auctionState: AuctionState | null;
  locked: boolean;
  teams: Team[];
  players: Player[];
  finishingAuction: boolean;
  onFinishAuction: () => void;
  onRefresh: () => void;
}) {
  const [bidIncrement, setBidIncrement] = useState(settings?.bid_increment ?? 100);
  const [bidIncrementThreshold, setBidIncrementThreshold] = useState(
    settings?.bid_increment_threshold ?? 1000
  );
  const [highBidIncrement, setHighBidIncrement] = useState(
    settings?.high_bid_increment ?? 200
  );
  const [bidIncrementThreshold2, setBidIncrementThreshold2] = useState(
    settings?.bid_increment_threshold_2 ?? 2000
  );
  const [highBidIncrement2, setHighBidIncrement2] = useState(
    settings?.high_bid_increment_2 ?? 500
  );
  const [maxPlayers, setMaxPlayers] = useState(settings?.max_players_per_team ?? 25);
  const [minPlayers, setMinPlayers] = useState(settings?.min_players_per_team ?? 15);
  const [timerEnabled, setTimerEnabled] = useState(settings?.timer_enabled ?? true);
  const [timerDuration, setTimerDuration] = useState(settings?.timer_duration_seconds ?? 30);
  const [defaultBudget, setDefaultBudget] = useState(settings?.default_team_budget ?? 1000000);
  const [defaultBase, setDefaultBase] = useState(settings?.default_base_price ?? 100);
  const [roundConfigs, setRoundConfigs] = useState<RoundConfig[]>(() =>
    getEffectiveRoundConfigs(settings)
  );
  const [savingRounds, setSavingRounds] = useState(false);
  const [currentAdminPass, setCurrentAdminPass] = useState("");
  const [adminPass, setAdminPass] = useState("");
  const [auctioneerPass, setAuctioneerPass] = useState("");
  const [updatingPasscode, setUpdatingPasscode] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setBidIncrement(settings.bid_increment);
      setBidIncrementThreshold(settings.bid_increment_threshold ?? 1000);
      setHighBidIncrement(settings.high_bid_increment ?? 200);
      setBidIncrementThreshold2(settings.bid_increment_threshold_2 ?? 2000);
      setHighBidIncrement2(settings.high_bid_increment_2 ?? 500);
      setMaxPlayers(settings.max_players_per_team);
      setMinPlayers(settings.min_players_per_team);
      setTimerEnabled(settings.timer_enabled);
      setTimerDuration(settings.timer_duration_seconds);
      setDefaultBudget(settings.default_team_budget);
      setDefaultBase(settings.default_base_price);
      setRoundConfigs(getEffectiveRoundConfigs(settings));
    }
  }, [settings]);

  const updateRoundConfigField = <K extends keyof RoundConfig>(
    roundNumber: 1 | 2 | 3 | 4,
    field: K,
    value: RoundConfig[K]
  ) => {
    setRoundConfigs((prev) =>
      prev.map((item) =>
        item.round === roundNumber ? { ...item, [field]: value } : item
      )
    );
  };

  const saveRoundSettings = async (applyToQueue = false) => {
    for (const rc of roundConfigs) {
      if (!rc.title.trim()) {
        toast.error(`Round ${rc.round} title cannot be empty`);
        return;
      }
      if (rc.player_count < 0 || rc.max_per_team < 0) {
        toast.error(`Round ${rc.round} counts and limits cannot be negative`);
        return;
      }
    }

    setSavingRounds(true);
    try {
      const normalizedConfigs = roundConfigs.map((rc) => ({
        ...rc,
        title: rc.title.trim(),
        short_title: rc.short_title.trim() || `R${rc.round}`,
        player_count: Math.max(0, Math.round(rc.player_count)),
        max_per_team: Math.max(0, Math.round(rc.max_per_team)),
      }));

      const { error } = await supabase
        .from("auction_settings")
        .update({ round_configs: normalizedConfigs })
        .eq("id", 1);

      if (error) {
        toast.error(error.message);
        return;
      }

      if (applyToQueue) {
        const { data: qData, error: qErr } = await supabase.rpc("randomize_tcl_queue");
        if (qErr || qData?.error) {
          toast.error(qData?.error || qErr?.message || "Saved settings, but failed to apply queue");
          onRefresh();
          return;
        }
        toast.success(`Saved & applied Rounds 1–4 to ${qData?.shuffled ?? players.length} players`);
      } else {
        toast.success("Round 1–4 customization saved");
      }
      onRefresh();
    } finally {
      setSavingRounds(false);
    }
  };

  const saveSettings = async () => {
    if (minPlayers > maxPlayers) {
      toast.error("Min players must be ≤ max players");
      return;
    }
    if (bidIncrement < 1 || highBidIncrement < 1 || highBidIncrement2 < 1) {
      toast.error("Bid increments must be at least ₹1");
      return;
    }
    if (bidIncrementThreshold < 0 || bidIncrementThreshold2 < 0) {
      toast.error("Thresholds cannot be negative");
      return;
    }
    if (
      bidIncrementThreshold > 0 &&
      bidIncrementThreshold2 > 0 &&
      bidIncrementThreshold2 <= bidIncrementThreshold
    ) {
      toast.error("Tier 3 threshold must be higher than Tier 2 threshold");
      return;
    }
    const { error } = await supabase.from("auction_settings").update({
      bid_increment: bidIncrement,
      bid_increment_threshold: bidIncrementThreshold,
      high_bid_increment: highBidIncrement,
      bid_increment_threshold_2: bidIncrementThreshold2,
      high_bid_increment_2: highBidIncrement2,
      max_players_per_team: maxPlayers,
      min_players_per_team: minPlayers,
      timer_enabled: timerEnabled,
      timer_duration_seconds: timerDuration,
      default_team_budget: defaultBudget,
      default_base_price: defaultBase,
    }).eq("id", 1);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Settings saved");
    onRefresh();
  };

  const handleLockAndStart = async () => {
    if (!confirm("Lock the auction and go live? Teams and players can no longer be added/removed.")) return;
    await supabase.from("auction_state").update({ status: "live" }).eq("id", 1);
    await supabase.from("app_config").update({ value: "true" }).eq("key", "auction_locked");
    toast.success("Auction is LIVE!");
    onRefresh();
  };

  const handlePause = async () => {
    await supabase.from("auction_state").update({ status: "paused" }).eq("id", 1);
    await supabase.from("app_config").update({ value: "false" }).eq("key", "auction_locked");
    toast.success("Auction paused — Admin editing unlocked (progress preserved)");
    onRefresh();
  };

  const handleResume = async () => {
    await supabase.from("auction_state").update({ status: "live" }).eq("id", 1);
    await supabase.from("app_config").update({ value: "true" }).eq("key", "auction_locked");
    toast.success("Auction resumed and locked");
    onRefresh();
  };

  const handleReset = async () => {
   if (!confirm("This will reset the entire auction. All bids, sold players, and team budgets will be cleared. Are you sure?")) return;
  if (!confirm("This action is IRREVERSIBLE. Continue?")) return;

  await supabase.from("bids").delete().neq("id", "00000000-0000-0000-0000-000000000000");

  await supabase.from("players").update({
    status: "unsold",
    sold_to: null,
    sold_price: null,
    main_auction_done: false,
  }).neq("id", "00000000-0000-0000-0000-000000000000");

  for (const team of teams) {
    await supabase.from("teams").update({
      budget_remaining: team.budget,
    }).eq("id", team.id);
  }

  await supabase.from("auction_state").update({
    current_player_id: null,
    status: "setup",
    current_highest_bid: 0,
    current_highest_team_id: null,
    timer_expires_at: null,
    current_round: 1,
    unsold_round_active: false,
  }).eq("id", 1);

  await supabase.from("app_config").update({ value: "false" }).eq("key", "auction_locked");
  await supabase.rpc("randomize_tcl_queue");

  toast.success("Auction has been fully reset into Rounds 1–4");
  onRefresh();
};

  const completionCheck = checkAuctionCompletionReady(
    players,
    teams,
    settings?.min_players_per_team
  );

  const updateAdminPasscode = async () => {
    if (!currentAdminPass.trim() || !adminPass.trim() || updatingPasscode) return;

    setUpdatingPasscode("admin_passcode");
    try {
      const { data: existing, error: fetchError } = await supabase
        .from("app_config")
        .select("value")
        .eq("key", "admin_passcode")
        .single();

      if (fetchError || !existing) {
        toast.error(fetchError?.message ?? "Could not verify current admin passcode");
        return;
      }

      if (existing.value !== currentAdminPass.trim()) {
        toast.error("Current admin passcode is incorrect");
        return;
      }

      const { error: updateError } = await supabase
        .from("app_config")
        .update({ value: adminPass.trim() })
        .eq("key", "admin_passcode");

      if (updateError) {
        toast.error(updateError.message);
        return;
      }

      setCurrentAdminPass("");
      setAdminPass("");
      toast.success("Admin passcode updated");
    } finally {
      setUpdatingPasscode(null);
    }
  };

  const updatePasscode = async (key: string, value: string) => {
    if (!value.trim() || updatingPasscode) return;
    setUpdatingPasscode(key);
    try {
      const { error } = await supabase
        .from("app_config")
        .update({ value: value.trim() })
        .eq("key", key);
      if (error) {
        toast.error(error.message);
        return;
      }
      if (key === "auctioneer_passcode") setAuctioneerPass("");
      toast.success("Passcode updated");
    } finally {
      setUpdatingPasscode(null);
    }
  };

  const isSetupStart =
    auctionState?.status === "setup" && (auctionState?.current_round ?? 1) === 1;

  return (
    <div className="space-y-8 max-w-4xl">
      {/* Rounds 1–4 Customization */}
      <section className="bg-surface-card border border-border rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h3 className="font-display text-xl tracking-wider text-gold">
              ROUNDS 1–4 CUSTOMIZATION
            </h3>
            <p className="text-xs text-txt-secondary mt-1">
              Customize round names, role filters, player counts (0 = all remaining), and per-team caps (0 = no limit).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRoundConfigs(DEFAULT_ROUND_CONFIGS.map((r) => ({ ...r })))}
            className="px-3 py-1.5 border border-border rounded-lg text-xs text-txt-secondary hover:border-gold hover:text-gold transition-colors"
          >
            Reset TCL Defaults
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {roundConfigs.map((cfg) => (
            <div
              key={cfg.round}
              className="rounded-xl bg-surface-secondary/60 border border-border p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-base tracking-wider text-gold">
                  ROUND {cfg.round}
                </span>
                <span className="text-[11px] font-mono text-txt-secondary">
                  {players.filter((p) => (p.auction_round ?? 1) === cfg.round).length} assigned
                </span>
              </div>

              <Field label="Round Title">
                <input
                  value={cfg.title}
                  onChange={(e) => updateRoundConfigField(cfg.round, "title", e.target.value)}
                  className="w-full px-3 py-2 bg-surface-primary border border-border rounded-lg text-xs text-txt-primary focus:outline-none focus:border-gold"
                />
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Short Badge">
                  <input
                    value={cfg.short_title}
                    onChange={(e) =>
                      updateRoundConfigField(cfg.round, "short_title", e.target.value)
                    }
                    className="w-full px-3 py-2 bg-surface-primary border border-border rounded-lg text-xs text-txt-primary focus:outline-none focus:border-gold"
                  />
                </Field>
                <Field label="Category / Role">
                  <select
                    value={cfg.role}
                    onChange={(e) =>
                      updateRoundConfigField(
                        cfg.round,
                        "role",
                        e.target.value as RoundRoleFilter
                      )
                    }
                    className="w-full px-3 py-2 bg-surface-primary border border-border rounded-lg text-xs text-txt-primary focus:outline-none focus:border-gold"
                  >
                    <option value="Batsman">Batsman</option>
                    <option value="All-rounder">All-rounder</option>
                    <option value="Bowler">Bowler</option>
                    <option value="Wicket-keeper">Wicket-keeper</option>
                    <option value="Any">Any Role</option>
                  </select>
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Players Count (0 = All)">
                  <input
                    type="number"
                    min={0}
                    value={cfg.player_count}
                    onChange={(e) =>
                      updateRoundConfigField(
                        cfg.round,
                        "player_count",
                        Math.max(0, Number(e.target.value) || 0)
                      )
                    }
                    className="w-full px-3 py-2 bg-surface-primary border border-border rounded-lg text-xs font-mono text-txt-primary focus:outline-none focus:border-gold"
                  />
                </Field>
                <Field label="Max / Team Cap (0 = None)">
                  <input
                    type="number"
                    min={0}
                    value={cfg.max_per_team}
                    onChange={(e) =>
                      updateRoundConfigField(
                        cfg.round,
                        "max_per_team",
                        Math.max(0, Number(e.target.value) || 0)
                      )
                    }
                    className="w-full px-3 py-2 bg-surface-primary border border-border rounded-lg text-xs font-mono text-txt-primary focus:outline-none focus:border-gold"
                  />
                </Field>
              </div>
            </div>
          ))}
        </div>

        {/* Live Role Distribution Info */}
        <div className="rounded-lg bg-surface-secondary/50 border border-border px-4 py-2.5 text-xs text-txt-secondary flex flex-wrap gap-x-5 gap-y-1">
          <span>
            Database Roster:{" "}
            <strong className="text-txt-primary">
              {players.filter((p) => p.role === "Batsman").length} Batters
            </strong>{" "}
            ·{" "}
            <strong className="text-txt-primary">
              {players.filter((p) => p.role === "All-rounder").length} All-rounders
            </strong>{" "}
            ·{" "}
            <strong className="text-txt-primary">
              {players.filter((p) => p.role === "Bowler").length} Bowlers
            </strong>{" "}
            (Total: {players.length})
          </span>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={savingRounds}
            onClick={() => saveRoundSettings(false)}
            className="px-5 py-2.5 bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider rounded-lg transition-colors disabled:opacity-50"
          >
            {savingRounds ? "SAVING..." : "SAVE ROUND SETTINGS"}
          </button>
          {isSetupStart && (
            <button
              type="button"
              disabled={savingRounds}
              onClick={() => saveRoundSettings(true)}
              className="px-5 py-2.5 border border-gold text-gold hover:bg-gold/10 font-display tracking-wider rounded-lg transition-colors disabled:opacity-50"
            >
              SAVE & APPLY TO PLAYERS QUEUE
            </button>
          )}
        </div>
      </section>

      {/* Auction Parameters */}
      <section className="bg-surface-card border border-border rounded-xl p-6">
        <h3 className="font-display text-xl tracking-wider mb-6">AUCTION PARAMETERS</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <Field label={`Bid Increment (Up to Tier 2: ${formatPrice(bidIncrement)})`}>
            <input type="number" value={bidIncrement} onChange={(e) => setBidIncrement(Number(e.target.value))} min={1} step={1} className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold" />
          </Field>
          <Field label={`Default Base Price (${formatPrice(defaultBase)})`}>
            <input type="number" value={defaultBase} onChange={(e) => setDefaultBase(Number(e.target.value))} min={0} step={1} className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold" />
          </Field>
          <Field label={`Tier 2 Threshold (${bidIncrementThreshold > 0 ? formatPrice(bidIncrementThreshold) : "Disabled"})`}>
            <input type="number" value={bidIncrementThreshold} onChange={(e) => setBidIncrementThreshold(Number(e.target.value))} min={0} step={1} className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold" />
          </Field>
          <Field label={`Tier 2 Increment (After ${formatPrice(bidIncrementThreshold)}: ${formatPrice(highBidIncrement)})`}>
            <input type="number" value={highBidIncrement} onChange={(e) => setHighBidIncrement(Number(e.target.value))} min={1} step={1} disabled={bidIncrementThreshold <= 0} className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold disabled:opacity-50" />
          </Field>
          <Field label={`Tier 3 Threshold (${bidIncrementThreshold2 > 0 ? formatPrice(bidIncrementThreshold2) : "Disabled"})`}>
            <input type="number" value={bidIncrementThreshold2} onChange={(e) => setBidIncrementThreshold2(Number(e.target.value))} min={0} step={1} className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold" />
          </Field>
          <Field label={`Tier 3 Increment (After ${formatPrice(bidIncrementThreshold2)}: ${formatPrice(highBidIncrement2)})`}>
            <input type="number" value={highBidIncrement2} onChange={(e) => setHighBidIncrement2(Number(e.target.value))} min={1} step={1} disabled={bidIncrementThreshold2 <= 0} className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold disabled:opacity-50" />
          </Field>
          <Field label="Max Players Per Team">
            <input type="number" value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))} min={1} className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold" />
          </Field>
          <Field label="Min Players Per Team (budget reservation)">
            <input type="number" value={minPlayers} onChange={(e) => setMinPlayers(Number(e.target.value))} min={0} className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold" />
          </Field>
          <Field label={`Default Team Budget (${formatPrice(defaultBudget)})`}>
            <input type="number" value={defaultBudget} onChange={(e) => setDefaultBudget(Number(e.target.value))} min={0} step={1} className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold" />
          </Field>
          <div className="sm:col-span-2 rounded-lg bg-surface-secondary/60 border border-border px-4 py-3 text-xs text-txt-secondary">
            <span>
              Active increment rule:{" "}
              <span className="text-gold font-mono">+{formatPrice(bidIncrement)}</span>
              {bidIncrementThreshold > 0 && (
                <>
                  {" "}up to <span className="text-txt-primary font-mono">{formatPrice(bidIncrementThreshold)}</span>, then{" "}
                  <span className="text-gold font-mono">+{formatPrice(highBidIncrement)}</span>
                </>
              )}
              {bidIncrementThreshold2 > 0 && (
                <>
                  {" "}up to <span className="text-txt-primary font-mono">{formatPrice(bidIncrementThreshold2)}</span>, then{" "}
                  <span className="text-gold font-mono">+{formatPrice(highBidIncrement2)}</span>
                </>
              )}
              . (Set a threshold to 0 to disable that tier.)
            </span>
          </div>
          <div className="sm:col-span-2 space-y-4">
            <div className="flex items-center gap-3">
              <label className="text-sm text-txt-secondary">Timer</label>
              <button
                onClick={() => setTimerEnabled(!timerEnabled)}
                className={clsx("w-12 h-6 rounded-full transition-colors relative", timerEnabled ? "bg-gold" : "bg-border")}
              >
                <span className={clsx("absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform", timerEnabled ? "left-[1.625rem]" : "left-0.5")} />
              </button>
              <span className="text-sm text-txt-secondary">{timerEnabled ? "Enabled" : "Disabled"}</span>
            </div>
            {timerEnabled && (
              <Field label="Timer Duration (seconds)">
                <input type="number" value={timerDuration} onChange={(e) => setTimerDuration(Number(e.target.value))} min={5} max={300} className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold" />
              </Field>
            )}
          </div>
        </div>
        <button onClick={saveSettings} className="mt-6 px-6 py-2.5 bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider rounded-lg transition-colors">
          SAVE SETTINGS
        </button>
      </section>

      {/* Live Broadcast Security */}
      <LiveBroadcastSecurityPanel />

      {/* Passcode Management */}
      <section className="bg-surface-card border border-border rounded-xl p-6">
        <h3 className="font-display text-xl tracking-wider mb-6">PASSCODES</h3>
        <div className="space-y-6">
          <div className="space-y-3 pb-5 border-b border-border/60">
            <p className="text-sm font-medium text-txt-primary">Admin Passcode</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Current (Old) Admin Passcode *">
                <input
                  type="password"
                  value={currentAdminPass}
                  onChange={(e) => setCurrentAdminPass(e.target.value)}
                  placeholder="Enter old passcode"
                  className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold"
                />
              </Field>
              <Field label="New Admin Passcode *">
                <input
                  type="password"
                  value={adminPass}
                  onChange={(e) => setAdminPass(e.target.value)}
                  placeholder="Enter new passcode"
                  className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold"
                />
              </Field>
            </div>
            <button
              type="button"
              onClick={updateAdminPasscode}
              disabled={!currentAdminPass.trim() || !adminPass.trim() || updatingPasscode !== null}
              className="px-4 py-2 border border-border rounded-lg text-sm hover:border-gold hover:text-gold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {updatingPasscode === "admin_passcode" ? "Updating..." : "Update Admin Passcode"}
            </button>
          </div>
          <div className="flex gap-3 items-end">
            <div className="flex-1">
              <Field label="Auctioneer Passcode">
                <input value={auctioneerPass} onChange={(e) => setAuctioneerPass(e.target.value)} placeholder="New passcode" className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold" />
              </Field>
            </div>
            <button
              type="button"
              onClick={() => updatePasscode("auctioneer_passcode", auctioneerPass)}
              disabled={!auctioneerPass.trim() || updatingPasscode !== null}
              className="px-4 py-2 border border-border rounded-lg text-sm hover:border-gold hover:text-gold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {updatingPasscode === "auctioneer_passcode" ? "Updating..." : "Update"}
            </button>
          </div>
        </div>
      </section>

      {/* Auction Control */}
      <section className="bg-surface-card border border-border rounded-xl p-6">
        <h3 className="font-display text-xl tracking-wider mb-6">AUCTION CONTROL</h3>
        <div className="flex flex-wrap gap-3">
          {!locked && auctionState?.status === "setup" && (
            <button onClick={handleLockAndStart} className="px-6 py-3 bg-accent-green hover:bg-accent-green/80 text-white font-display tracking-wider rounded-lg transition-colors">
              LOCK & START AUCTION
            </button>
          )}
          {auctionState?.status === "live" && (
            <button onClick={handlePause} className="px-6 py-3 bg-yellow-600 hover:bg-yellow-700 text-white font-display tracking-wider rounded-lg transition-colors">
              PAUSE AUCTION
            </button>
          )}
          {auctionState?.status === "paused" && (
            <button onClick={handleResume} className="px-6 py-3 bg-accent-green hover:bg-accent-green/80 text-white font-display tracking-wider rounded-lg transition-colors">
              RESUME AUCTION
            </button>
          )}
          {auctionState?.status === "live" && (
            <button
              onClick={onFinishAuction}
              disabled={!completionCheck.ready || finishingAuction}
              title={completionCheck.message ?? undefined}
              className="px-6 py-3 bg-accent-blue hover:bg-accent-blue/80 text-white font-display tracking-wider rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {finishingAuction ? "FINISHING..." : "FINISH AUCTION & SAVE TEAMS"}
            </button>
          )}
          <button onClick={handleReset} className="px-6 py-3 bg-accent-red/20 border border-accent-red/50 text-accent-red hover:bg-accent-red/30 font-display tracking-wider rounded-lg transition-colors">
            RESET ENTIRE AUCTION
          </button>
        </div>
        {!completionCheck.ready && auctionState?.status !== "completed" && (
          <p className="text-xs text-txt-secondary mt-3">
            Completion rule: {completionCheck.message}
          </p>
        )}
        <p className="text-txt-secondary text-xs mt-4">
          Current status: <span className="font-mono text-gold">{auctionState?.status ?? "loading..."}</span>
          {locked && <span className="ml-3 text-accent-red">(Locked)</span>}
        </p>
      </section>
    </div>
  );
}

// ─── Overview Tab ───────────────────────────────────────────────────────────
function OverviewTab({
  players,
  teams,
  auctionState,
  savedSnapshot,
}: {
  players: Player[];
  teams: Team[];
  auctionState: AuctionState | null;
  savedSnapshot: SavedAuctionSnapshot | null;
}) {
  const {
    downloadingTeamId,
    downloadingAll,
    isExporting,
    exportTeamSheet,
    exportAllTeamSheets,
  } = useTeamSheetExport(savedSnapshot?.savedAt);
  const teamSheets = resolveTeamSheetSources(teams, players, savedSnapshot);
  const teamSheetMap = new Map(teamSheets.map((sheet, idx) => [sheet.id, { sheet, idx }]));

  const sold = players.filter((p) => p.status === "sold");
  const unsold = players.filter((p) => p.status === "unsold");
  const onAuction = players.filter((p) => p.status === "on_auction");
  const highestSale = sold.length > 0 ? Math.max(...sold.map((p) => p.sold_price ?? 0)) : 0;

  const teamSquads = new Map<string, Player[]>();
  sold.forEach((p) => {
    if (p.sold_to) {
      const list = teamSquads.get(p.sold_to) ?? [];
      list.push(p);
      teamSquads.set(p.sold_to, list);
    }
  });

  return (
    <div className="space-y-8">
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          { label: "Total Players", value: players.length, color: "text-txt-primary" },
          { label: "Sold", value: sold.length, color: "text-accent-green" },
          { label: "Unsold", value: unsold.length, color: "text-txt-secondary" },
          { label: "On Auction", value: onAuction.length, color: "text-gold" },
          { label: "Highest Sale", value: formatPrice(highestSale), color: "text-gold" },
        ].map((stat) => (
          <div key={stat.label} className="bg-surface-card border border-border rounded-xl p-4 text-center">
            <p className="text-txt-secondary text-xs uppercase tracking-wider mb-1">{stat.label}</p>
            <p className={clsx("font-display text-3xl", stat.color)}>{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Teams Summary */}
      <div>
        <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
          <h3 className="font-display text-xl tracking-wider">TEAMS</h3>
          <button
            type="button"
            disabled={isExporting || teamSheets.length === 0}
            onClick={() => exportAllTeamSheets(teamSheets)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gold/40 text-gold hover:bg-gold/10 text-xs font-medium transition-colors disabled:opacity-50"
          >
            <Download size={13} />
            {downloadingAll ? "Exporting PDF..." : "Export All Sheets (PDF)"}
          </button>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {teams.map((team) => {
            const entry = teamSheetMap.get(team.id);
            const squad = teamSquads.get(team.id) ?? [];
            const spent = team.budget - team.budget_remaining;
            const pct = team.budget > 0 ? (spent / team.budget) * 100 : 0;

            return (
              <div key={team.id} className="bg-surface-card border border-border rounded-xl p-4">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-2 h-8 rounded-full shrink-0" style={{ backgroundColor: team.primary_color }} />
                    <TeamLogo src={team.logo_url} name={team.name} color={team.primary_color} size="sm" />
                    <div className="min-w-0">
                      <h4 className="font-medium truncate">{team.name}</h4>
                      <p className="text-xs text-txt-secondary">{squad.length} players | Spent: {formatPrice(spent)}</p>
                    </div>
                  </div>
                  {entry && (
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => exportTeamSheet(entry.sheet, entry.idx, teamSheets.length)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border text-[11px] text-txt-secondary hover:border-gold hover:text-gold transition-colors shrink-0 disabled:opacity-50"
                    >
                      <Download size={12} />
                      {downloadingTeamId === team.id ? "..." : "PDF"}
                    </button>
                  )}
                </div>
                <div className="mb-3">
                  <div className="flex justify-between text-xs text-txt-secondary mb-1">
                    <span>{formatPrice(team.budget_remaining)} remaining</span>
                    <span>{Math.round(pct)}%</span>
                  </div>
                  <div className="h-2 bg-surface-secondary rounded-full overflow-hidden">
                    <div className="h-full bg-gold rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                {squad.length > 0 && (
                  <div className="space-y-1">
                    {squad.map((p) => (
                      <div key={p.id} className="flex justify-between text-xs">
                        <span className="text-txt-secondary">{p.name}</span>
                        <span className="font-mono text-gold">{formatPrice(p.sold_price ?? 0)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Round info */}
      {auctionState && (
        <p className="text-txt-secondary text-sm">
          Current Round: <span className="text-gold font-mono">{auctionState.current_round}</span>
          {" | "}Status: <span className="text-gold font-mono">{auctionState.status}</span>
        </p>
      )}
    </div>
  );
}

// ─── Team Management & Auction Queue Tab ────────────────────────────────────
function TeamManagementTab({
  players,
  teams,
  settings,
  auctionState,
  savedSnapshot,
  selectedTeamId,
  onSelectTeam,
  onRefresh,
}: {
  players: Player[];
  teams: Team[];
  settings: AuctionSettings | null;
  auctionState: AuctionState | null;
  savedSnapshot: SavedAuctionSnapshot | null;
  selectedTeamId: string;
  onSelectTeam: (id: string) => void;
  onRefresh: () => void;
}) {
  const {
    downloadingTeamId,
    isExporting,
    exportTeamSheet,
  } = useTeamSheetExport(savedSnapshot?.savedAt);
  const [releasingPlayerId, setReleasingPlayerId] = useState<string | null>(null);
  const [assignPlayerId, setAssignPlayerId] = useState("");
  const [assignPrice, setAssignPrice] = useState<number>(0);
  const [assigning, setAssigning] = useState(false);

  const [budgetDelta, setBudgetDelta] = useState<number>(0);
  const [adjustingBudget, setAdjustingBudget] = useState(false);

  const [editingRosterId, setEditingRosterId] = useState<string | null>(null);
  const [reassignTeamId, setReassignTeamId] = useState("");
  const [reassignPrice, setReassignPrice] = useState<number>(0);
  const [savingReassign, setSavingReassign] = useState(false);

  const [queueBusy, setQueueBusy] = useState(false);
  const [jumpPlayerId, setJumpPlayerId] = useState("");
  const [swapPlayerId, setSwapPlayerId] = useState("");
  const [requeuePlayerId, setRequeuePlayerId] = useState("");
  const [requeuePlacement, setRequeuePlacement] = useState<"end" | "front">("end");

  const isAnyActionBusy =
    releasingPlayerId !== null || assigning || adjustingBudget || savingReassign || queueBusy;

  const roundInfo = getActiveRoundInfo(auctionState, settings);
  const currentPlayer =
    (auctionState?.current_player_id
      ? players.find((p) => p.id === auctionState.current_player_id)
      : undefined) ?? players.find((p) => p.status === "on_auction");
  const leadingTeam = auctionState?.current_highest_team_id
    ? teams.find((t) => t.id === auctionState.current_highest_team_id)
    : undefined;

  // Derive upcoming queue for the currently active round/cycle
  const upcomingQueue = getRoundRemainingPlayers(players, auctionState);
  const nextUpPlayers = upcomingQueue.slice(0, 5);

  // Unsold players already presented in their round (deferred to Round 5 / next cycle by default)
  const deferredUnsoldPlayers = players
    .filter((p) => p.status === "unsold" && Boolean(p.main_auction_done))
    .sort((a, b) => {
      const aInRound = roundInfo.isUnsoldRound || (a.auction_round ?? 1) === roundInfo.displayRound ? 0 : 1;
      const bInRound = roundInfo.isUnsoldRound || (b.auction_round ?? 1) === roundInfo.displayRound ? 0 : 1;
      if (aInRound !== bInRound) return aInRound - bInRound;
      return a.name.localeCompare(b.name);
    });

  const wentUnsoldInCurrentRound = deferredUnsoldPlayers.filter(
    (p) => roundInfo.isUnsoldRound || (p.auction_round ?? 1) === roundInfo.displayRound
  );

  const unsoldAssignablePlayers = players
    .filter((p) => p.status === "unsold")
    .sort((a, b) => a.name.localeCompare(b.name));

  const selectedTeam = teams.find((t) => t.id === selectedTeamId);
  const teamRoster = selectedTeam
    ? players
        .filter((p) => p.sold_to === selectedTeam.id)
        .sort((a, b) => (b.sold_price ?? 0) - (a.sold_price ?? 0))
    : [];
  const teamSpent = selectedTeam
    ? selectedTeam.budget - selectedTeam.budget_remaining
    : 0;

  // Clear inline forms when switching teams
  useEffect(() => {
    setEditingRosterId(null);
    setAssignPlayerId("");
    setAssignPrice(0);
    setBudgetDelta(0);
  }, [selectedTeamId]);

  const handleReleasePlayer = async (player: Player) => {
    if (!selectedTeam || isAnyActionBusy) return;

    const soldPrice = player.sold_price ?? 0;
    const expectedRefund = Math.round(soldPrice * 0.7);
    const confirmed = window.confirm(
      `Remove ${player.name} from ${selectedTeam.name}?\n\n` +
        `Purchase Price: ${formatPrice(soldPrice)}\n` +
        `70% Refund: ${formatPrice(expectedRefund)}\n\n` +
        `The player will return to the unsold auction pool.`
    );
    if (!confirmed) return;

    setReleasingPlayerId(player.id);
    try {
      const { data, error } = await supabase.rpc("release_player_from_team", {
        p_player_id: player.id,
        p_team_id: selectedTeam.id,
      });

      if (error) {
        toast.error(error.message);
        return;
      }

      if (data?.error) {
        toast.error(data.error);
        return;
      }

      const refundAmount =
        typeof data?.refund === "number" ? data.refund : expectedRefund;
      toast.success(
        `${player.name} released. Refund credited: ${formatPrice(refundAmount)}`
      );
      onRefresh();
    } finally {
      setReleasingPlayerId(null);
    }
  };

  const handleAssignUnsoldPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeam || !assignPlayerId || isAnyActionBusy) return;

    if (!Number.isFinite(assignPrice) || assignPrice < 0) {
      toast.error("Enter a valid non-negative price");
      return;
    }

    const price = Math.round(assignPrice);
    if (
      settings &&
      teamRoster.length >= settings.max_players_per_team
    ) {
      toast.error(
        `${selectedTeam.name} has reached the max squad size (${settings.max_players_per_team})`
      );
      return;
    }

    const targetPlayer = unsoldAssignablePlayers.find((p) => p.id === assignPlayerId);
    if (!targetPlayer) {
      toast.error("Selected player is no longer unsold");
      return;
    }

    const confirmed = window.confirm(
      `Assign ${targetPlayer.name} to ${selectedTeam.name} for ${formatPrice(price)}?\n\n` +
        `Remaining budget will change from ${formatPrice(selectedTeam.budget_remaining)} to ${formatPrice(selectedTeam.budget_remaining - price)}.`
    );
    if (!confirmed) return;

    setAssigning(true);
    try {
      const [{ data: freshTeam, error: teamErr }, { data: freshPlayer, error: playerErr }] =
        await Promise.all([
          supabase.from("teams").select("id, budget_remaining").eq("id", selectedTeam.id).single(),
          supabase.from("players").select("id, status").eq("id", targetPlayer.id).single(),
        ]);

      if (teamErr || !freshTeam) {
        toast.error(teamErr?.message ?? "Could not load team");
        return;
      }
      if (playerErr || !freshPlayer) {
        toast.error(playerErr?.message ?? "Could not load player");
        return;
      }
      if (freshPlayer.status !== "unsold") {
        toast.error("This player is no longer unsold");
        onRefresh();
        return;
      }
      if (freshTeam.budget_remaining < price) {
        toast.error(
          `Insufficient remaining budget (${formatPrice(freshTeam.budget_remaining)})`
        );
        return;
      }

      const { data: updatedPlayer, error: updatePlayerErr } = await supabase
        .from("players")
        .update({
          status: "sold",
          sold_to: selectedTeam.id,
          sold_price: price,
        })
        .eq("id", targetPlayer.id)
        .eq("status", "unsold")
        .select();

      if (updatePlayerErr || !updatedPlayer || updatedPlayer.length === 0) {
        toast.error(updatePlayerErr?.message ?? "Player assignment failed");
        onRefresh();
        return;
      }

      const { error: updateTeamErr } = await supabase
        .from("teams")
        .update({ budget_remaining: freshTeam.budget_remaining - price })
        .eq("id", selectedTeam.id);

      if (updateTeamErr) {
        // Roll back player update if team budget update fails
        await supabase
          .from("players")
          .update({ status: "unsold", sold_to: null, sold_price: null })
          .eq("id", targetPlayer.id);
        toast.error(updateTeamErr.message);
        return;
      }

      toast.success(
        `${targetPlayer.name} assigned to ${selectedTeam.name} for ${formatPrice(price)}`
      );
      setAssignPlayerId("");
      setAssignPrice(0);
      onRefresh();
    } finally {
      setAssigning(false);
    }
  };

  const handleAdjustBudget = async (direction: 1 | -1) => {
    if (!selectedTeam || isAnyActionBusy) return;
    if (!Number.isFinite(budgetDelta) || budgetDelta <= 0) {
      toast.error("Enter a positive adjustment amount");
      return;
    }

    const amount = Math.round(budgetDelta);
    const delta = direction * amount;
    const label = direction > 0 ? "Increase" : "Decrease";
    const previewNext = selectedTeam.budget_remaining + delta;
    if (previewNext < 0) {
      toast.error("Remaining budget cannot go below ₹0");
      return;
    }

    const confirmed = window.confirm(
      `${label} ${selectedTeam.name}'s remaining budget by ${formatPrice(amount)}?\n\n` +
        `Current: ${formatPrice(selectedTeam.budget_remaining)}\n` +
        `New: ${formatPrice(previewNext)}`
    );
    if (!confirmed) return;

    setAdjustingBudget(true);
    try {
      const { data: freshTeam, error: fetchErr } = await supabase
        .from("teams")
        .select("budget_remaining")
        .eq("id", selectedTeam.id)
        .single();

      if (fetchErr || !freshTeam) {
        toast.error(fetchErr?.message ?? "Failed to read current team budget");
        return;
      }

      const nextRemaining = freshTeam.budget_remaining + delta;
      if (nextRemaining < 0) {
        toast.error("Remaining budget cannot go below ₹0");
        return;
      }

      const { error: updateErr } = await supabase
        .from("teams")
        .update({ budget_remaining: nextRemaining })
        .eq("id", selectedTeam.id);

      if (updateErr) {
        toast.error(updateErr.message);
        return;
      }

      toast.success(
        `Remaining budget updated to ${formatPrice(nextRemaining)}`
      );
      setBudgetDelta(0);
      onRefresh();
    } finally {
      setAdjustingBudget(false);
    }
  };

  const startEditingAssignment = (player: Player) => {
    if (editingRosterId === player.id) {
      setEditingRosterId(null);
      return;
    }
    setEditingRosterId(player.id);
    setReassignTeamId(player.sold_to ?? selectedTeamId);
    setReassignPrice(player.sold_price ?? 0);
  };

  const handleSaveReassignment = async (player: Player) => {
    if (!selectedTeam || !reassignTeamId || isAnyActionBusy) return;
    if (!Number.isFinite(reassignPrice) || reassignPrice < 0) {
      toast.error("Enter a valid non-negative price");
      return;
    }

    const oldPrice = player.sold_price ?? 0;
    const newPrice = Math.round(reassignPrice);
    const targetTeam = teams.find((t) => t.id === reassignTeamId);
    if (!targetTeam) {
      toast.error("Select a valid target team");
      return;
    }

    if (reassignTeamId === selectedTeam.id && newPrice === oldPrice) {
      setEditingRosterId(null);
      return;
    }

    if (reassignTeamId !== selectedTeam.id && settings) {
      const targetSquadCount = players.filter((p) => p.sold_to === reassignTeamId).length;
      if (targetSquadCount >= settings.max_players_per_team) {
        toast.error(
          `${targetTeam.name} has reached the max squad size (${settings.max_players_per_team})`
        );
        return;
      }
    }

    const confirmMsg =
      reassignTeamId === selectedTeam.id
        ? `Update ${player.name}'s sold price from ${formatPrice(oldPrice)} to ${formatPrice(newPrice)} for ${selectedTeam.name}?`
        : `Move ${player.name} from ${selectedTeam.name} to ${targetTeam.name} for ${formatPrice(newPrice)}?\n\n` +
          `${selectedTeam.name} will be refunded 100% of ${formatPrice(oldPrice)} (mistake correction), and ${targetTeam.name} will be charged ${formatPrice(newPrice)}.`;

    if (!window.confirm(confirmMsg)) return;

    setSavingReassign(true);
    try {
      const { data: freshPlayer, error: pErr } = await supabase
        .from("players")
        .select("id, status, sold_to, sold_price")
        .eq("id", player.id)
        .single();

      if (pErr || !freshPlayer || freshPlayer.status !== "sold" || freshPlayer.sold_to !== selectedTeam.id) {
        toast.error(pErr?.message ?? "Player assignment changed externally — refreshing");
        onRefresh();
        return;
      }

      const freshOldPrice = freshPlayer.sold_price ?? 0;

      if (reassignTeamId === selectedTeam.id) {
        const { data: freshTeam, error: tErr } = await supabase
          .from("teams")
          .select("budget_remaining")
          .eq("id", selectedTeam.id)
          .single();

        if (tErr || !freshTeam) {
          toast.error(tErr?.message ?? "Could not load team");
          return;
        }

        const nextBudget = freshTeam.budget_remaining + freshOldPrice - newPrice;
        if (nextBudget < 0) {
          toast.error("Insufficient remaining budget for updated price");
          return;
        }

        const { error: uPlayerErr } = await supabase
          .from("players")
          .update({ sold_price: newPrice })
          .eq("id", player.id);

        if (uPlayerErr) {
          toast.error(uPlayerErr.message);
          return;
        }

        const { error: uTeamErr } = await supabase
          .from("teams")
          .update({ budget_remaining: nextBudget })
          .eq("id", selectedTeam.id);

        if (uTeamErr) {
          await supabase
            .from("players")
            .update({ sold_price: freshOldPrice })
            .eq("id", player.id);
          toast.error(uTeamErr.message);
          return;
        }

        toast.success(`Updated ${player.name}'s price to ${formatPrice(newPrice)}`);
      } else {
        const [{ data: freshSource, error: sErr }, { data: freshTarget, error: tErr }] =
          await Promise.all([
            supabase.from("teams").select("budget_remaining").eq("id", selectedTeam.id).single(),
            supabase.from("teams").select("budget_remaining").eq("id", reassignTeamId).single(),
          ]);

        if (sErr || !freshSource || tErr || !freshTarget) {
          toast.error(sErr?.message ?? tErr?.message ?? "Could not load team budgets");
          return;
        }

        if (freshTarget.budget_remaining < newPrice) {
          toast.error(
            `${targetTeam.name} has insufficient remaining budget (${formatPrice(freshTarget.budget_remaining)})`
          );
          return;
        }

        const { error: uPlayerErr } = await supabase
          .from("players")
          .update({ sold_to: reassignTeamId, sold_price: newPrice })
          .eq("id", player.id)
          .eq("sold_to", selectedTeam.id);

        if (uPlayerErr) {
          toast.error(uPlayerErr.message);
          return;
        }

        const { error: uSourceErr } = await supabase
          .from("teams")
          .update({ budget_remaining: freshSource.budget_remaining + freshOldPrice })
          .eq("id", selectedTeam.id);

        if (uSourceErr) {
          await supabase
            .from("players")
            .update({ sold_to: selectedTeam.id, sold_price: freshOldPrice })
            .eq("id", player.id);
          toast.error(uSourceErr.message);
          return;
        }

        const { error: uTargetErr } = await supabase
          .from("teams")
          .update({ budget_remaining: freshTarget.budget_remaining - newPrice })
          .eq("id", reassignTeamId);

        if (uTargetErr) {
          await supabase
            .from("teams")
            .update({ budget_remaining: freshSource.budget_remaining })
            .eq("id", selectedTeam.id);
          await supabase
            .from("players")
            .update({ sold_to: selectedTeam.id, sold_price: freshOldPrice })
            .eq("id", player.id);
          toast.error(uTargetErr.message);
          return;
        }

        toast.success(
          `Moved ${player.name} to ${targetTeam.name} for ${formatPrice(newPrice)}`
        );
      }

      setEditingRosterId(null);
      onRefresh();
    } finally {
      setSavingReassign(false);
    }
  };

  const commitQueueOrder = async (ordered: Player[], successMessage: string) => {
    setQueueBusy(true);
    try {
      const baseOrder = Math.min(
        ...ordered.map((p, idx) => p.queue_order ?? idx + 1)
      );
      for (let i = 0; i < ordered.length; i++) {
        const nextOrder = baseOrder + i;
        if (ordered[i].queue_order !== nextOrder) {
          const { error } = await supabase
            .from("players")
            .update({ queue_order: nextOrder })
            .eq("id", ordered[i].id);
          if (error) {
            toast.error(error.message);
            return;
          }
        }
      }
      toast.success(successMessage);
      onRefresh();
    } finally {
      setQueueBusy(false);
    }
  };

  const handleMoveInQueue = async (fromIndex: number, toIndex: number) => {
    if (isAnyActionBusy || toIndex < 0 || toIndex >= upcomingQueue.length) return;
    const updated = [...upcomingQueue];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    await commitQueueOrder(
      updated,
      toIndex === 0
        ? `${moved.name} moved to Next #1`
        : `${moved.name} moved to #${toIndex + 1} in queue`
    );
  };

  const handleBringToFront = async (playerId: string) => {
    const idx = upcomingQueue.findIndex((p) => p.id === playerId);
    if (idx <= 0) return;
    await handleMoveInQueue(idx, 0);
    setJumpPlayerId("");
  };

  const handleShuffleQueue = async () => {
    if (isAnyActionBusy || upcomingQueue.length <= 1) return;
    if (!window.confirm(`Randomize all ${upcomingQueue.length} waiting players in the queue?`)) return;
    const shuffled = [...upcomingQueue].sort(() => Math.random() - 0.5);
    await commitQueueOrder(shuffled, `Shuffled ${shuffled.length} players in queue`);
  };

  const handleSwapActivePlayer = async () => {
    if (isAnyActionBusy || !currentPlayer || !swapPlayerId) return;
    if (auctionState?.current_highest_team_id) {
      toast.error("Cannot swap active player after a bid has been placed");
      return;
    }

    const replacement = upcomingQueue.find((p) => p.id === swapPlayerId);
    if (!replacement) {
      toast.error("Selected replacement player is no longer available");
      return;
    }

    const confirmed = window.confirm(
      `Swap ${currentPlayer.name} (on block) with ${replacement.name}?\n\n` +
        `${currentPlayer.name} will return to the waiting queue and ${replacement.name} will go live immediately.`
    );
    if (!confirmed) return;

    setQueueBusy(true);
    try {
      const { data: freshState, error: stateErr } = await supabase
        .from("auction_state")
        .select("current_player_id, current_highest_team_id, unsold_round_active")
        .eq("id", 1)
        .single();

      if (stateErr || !freshState) {
        toast.error(stateErr?.message ?? "Could not verify auction state");
        return;
      }
      if (freshState.current_player_id !== currentPlayer.id) {
        toast.error("Active player already changed — refreshing");
        onRefresh();
        return;
      }
      if (freshState.current_highest_team_id) {
        toast.error("A bid was just placed — cannot swap active player");
        onRefresh();
        return;
      }

      const { error: returnErr } = await supabase
        .from("players")
        .update({
          status: "unsold",
          main_auction_done: false,
        })
        .eq("id", currentPlayer.id);

      if (returnErr) {
        toast.error(returnErr.message);
        return;
      }

      const { error: nextErr } = await supabase
        .from("players")
        .update({
          status: "on_auction",
          main_auction_done: true,
        })
        .eq("id", replacement.id);

      if (nextErr) {
        await supabase
          .from("players")
          .update({ status: "on_auction", main_auction_done: true })
          .eq("id", currentPlayer.id);
        toast.error(nextErr.message);
        return;
      }

      const timerExpires = settings?.timer_enabled
        ? new Date(Date.now() + settings.timer_duration_seconds * 1000).toISOString()
        : null;

      const { error: auctionUpdateErr } = await supabase
        .from("auction_state")
        .update({
          current_player_id: replacement.id,
          current_highest_bid: replacement.base_price,
          current_highest_team_id: null,
          timer_expires_at: timerExpires,
          last_updated: new Date().toISOString(),
        })
        .eq("id", 1);

      if (auctionUpdateErr) {
        toast.error(auctionUpdateErr.message);
        return;
      }

      toast.success(`Swapped active player to ${replacement.name}`);
      setSwapPlayerId("");
      onRefresh();
    } finally {
      setQueueBusy(false);
    }
  };

  const handleRequeueUnsoldPlayer = async () => {
    if (isAnyActionBusy || !requeuePlayerId) return;
    const target = deferredUnsoldPlayers.find((p) => p.id === requeuePlayerId);
    if (!target) {
      toast.error("Selected player is no longer deferred unsold");
      return;
    }

    setQueueBusy(true);
    try {
      const targetRound = roundInfo.isUnsoldRound
        ? target.auction_round ?? 1
        : roundInfo.displayRound;

      const updatedQueue =
        requeuePlacement === "front"
          ? [target, ...upcomingQueue]
          : [...upcomingQueue, target];

      const { error: resetErr } = await supabase
        .from("players")
        .update({
          main_auction_done: false,
          auction_round: targetRound,
        })
        .eq("id", target.id)
        .eq("status", "unsold");

      if (resetErr) {
        toast.error(resetErr.message);
        return;
      }

      const baseOrder = Math.max(
        1,
        Math.min(...updatedQueue.map((p, idx) => p.queue_order ?? idx + 1))
      );

      for (let i = 0; i < updatedQueue.length; i++) {
        const nextOrder = baseOrder + i;
        if (updatedQueue[i].queue_order !== nextOrder) {
          const { error: orderErr } = await supabase
            .from("players")
            .update({ queue_order: nextOrder })
            .eq("id", updatedQueue[i].id);
          if (orderErr) {
            toast.error(orderErr.message);
            return;
          }
        }
      }

      toast.success(
        `${target.name} re-queued into ${roundInfo.shortTitle} (${
          requeuePlacement === "front" ? "Next #1" : "end of queue"
        })`
      );
      setRequeuePlayerId("");
      onRefresh();
    } finally {
      setQueueBusy(false);
    }
  };

  const handleRequeueAllUnsoldInRound = async () => {
    if (isAnyActionBusy || wentUnsoldInCurrentRound.length === 0) return;
    if (
      !window.confirm(
        `Re-queue all ${wentUnsoldInCurrentRound.length} unsold player(s) back into ${roundInfo.shortTitle}?`
      )
    ) {
      return;
    }

    setQueueBusy(true);
    try {
      const ids = wentUnsoldInCurrentRound.map((p) => p.id);
      const { error } = await supabase
        .from("players")
        .update({ main_auction_done: false })
        .in("id", ids)
        .eq("status", "unsold");

      if (error) {
        toast.error(error.message);
        return;
      }

      toast.success(
        `Re-queued ${ids.length} unsold player(s) back into ${roundInfo.shortTitle}`
      );
      setRequeuePlayerId("");
      onRefresh();
    } finally {
      setQueueBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Auction Queue Preview */}
      <section className="bg-surface-card border border-border rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <ListOrdered size={20} className="text-gold" />
            <div>
              <h2 className="font-display text-2xl text-gold tracking-wider">
                AUCTION QUEUE
              </h2>
              <p className="text-xs text-txt-secondary">
                Live view of the active player and upcoming queue order
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full bg-surface-secondary text-txt-secondary">
              {roundInfo.shortTitle}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-gold/15 text-gold font-mono">
              {upcomingQueue.length} waiting in round
            </span>
          </div>
        </div>

        <RoundRoadmapBanner auctionState={auctionState} settings={settings} showGuideToggle={false} />

        {/* Currently Active Player */}
        <div>
          <p className="text-xs uppercase tracking-wider text-txt-secondary mb-2">
            Currently On Block
          </p>
          {currentPlayer ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-surface-secondary/70 border border-gold/40">
                <div className="flex items-center gap-4 min-w-0">
                  <PlayerPhoto
                    src={currentPlayer.photo_url}
                    alt={currentPlayer.name}
                    className="w-14 h-14 rounded-lg border border-border shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Gavel size={14} className="text-gold shrink-0" />
                      <span className="font-medium text-txt-primary truncate">
                        {currentPlayer.name}
                      </span>
                      <StatusBadge status={currentPlayer.status} />
                    </div>
                    <div className="flex items-center gap-3 text-xs text-txt-secondary mt-1 flex-wrap">
                      <span>{currentPlayer.role}</span>
                      {currentPlayer.queue_order != null && (
                        <span className="font-mono">Queue #{currentPlayer.queue_order}</span>
                      )}
                      <span className="font-mono">
                        Base: {formatPrice(currentPlayer.base_price)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-lg text-gold">
                    {formatPrice(auctionState?.current_highest_bid ?? currentPlayer.base_price)}
                  </p>
                  <p className="text-xs text-txt-secondary">
                    {leadingTeam ? leadingTeam.name : "No bids yet"}
                  </p>
                </div>
              </div>

              {upcomingQueue.length > 0 && (
                !auctionState?.current_highest_team_id ? (
                  <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-surface-secondary/40 border border-border">
                    <span className="text-xs text-txt-secondary flex items-center gap-1.5">
                      <ArrowLeftRight size={14} className="text-gold" />
                      Swap active player (no bids yet):
                    </span>
                    <select
                      value={swapPlayerId}
                      onChange={(e) => setSwapPlayerId(e.target.value)}
                      className="flex-1 min-w-[200px] px-3 py-2 bg-surface-secondary border border-border rounded-lg text-xs text-txt-primary focus:outline-none focus:border-gold"
                    >
                      <option value="">Select replacement player...</option>
                      {upcomingQueue.map((p, idx) => (
                        <option key={p.id} value={p.id}>
                          #{idx + 1} · {p.name} ({p.role})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!swapPlayerId || isAnyActionBusy}
                      onClick={handleSwapActivePlayer}
                      className="px-3.5 py-2 text-xs bg-gold hover:bg-gold-dim text-surface-primary font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {queueBusy ? "Swapping..." : "Swap On Block"}
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-txt-secondary">
                    Bidding is active on {currentPlayer.name} — sell or clear before swapping the active player.
                  </p>
                )
              )}
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-surface-secondary/40 border border-border text-sm text-txt-secondary">
              No player is currently on the block.
            </div>
          )}
        </div>

        {/* Up Next Players */}
        <div>
          <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
            <p className="text-xs uppercase tracking-wider text-txt-secondary">
              Up Next ({nextUpPlayers.length} of {upcomingQueue.length}) — Rearrange anytime
            </p>
            {upcomingQueue.length > 1 && (
              <button
                type="button"
                disabled={isAnyActionBusy}
                onClick={handleShuffleQueue}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs border border-border rounded-lg text-txt-secondary hover:border-gold hover:text-gold transition-colors disabled:opacity-50"
              >
                <Shuffle size={12} /> Shuffle Remaining
              </button>
            )}
          </div>
          {nextUpPlayers.length === 0 ? (
            <div className="p-4 rounded-xl bg-surface-secondary/40 border border-border text-sm text-txt-secondary">
              No more players waiting in the current queue.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                {nextUpPlayers.map((player, index) => (
                  <div
                    key={player.id}
                    className="flex flex-col justify-between gap-2.5 p-3 rounded-xl bg-surface-secondary/50 border border-border"
                  >
                    <div className="flex items-center gap-3">
                      <PlayerPhoto
                        src={player.photo_url}
                        alt={player.name}
                        className="w-12 h-12 rounded-lg border border-border shrink-0"
                        iconSize={20}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-gold font-mono">
                          <span>Next #{index + 1}</span>
                          {player.queue_order != null && (
                            <span className="text-txt-secondary">
                              (Pos {player.queue_order})
                            </span>
                          )}
                        </div>
                        <p className="font-medium text-sm text-txt-primary truncate">
                          {player.name}
                        </p>
                        <p className="text-xs text-txt-secondary truncate">
                          {player.role} · {formatPrice(player.base_price)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1 pt-2 border-t border-border/50">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={index === 0 || isAnyActionBusy}
                          onClick={() => handleMoveInQueue(index, index - 1)}
                          title="Move Up"
                          className="p-1.5 rounded-md border border-border text-txt-secondary hover:border-gold hover:text-gold transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={index === upcomingQueue.length - 1 || isAnyActionBusy}
                          onClick={() => handleMoveInQueue(index, index + 1)}
                          title="Move Down"
                          className="p-1.5 rounded-md border border-border text-txt-secondary hover:border-gold hover:text-gold transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <ArrowDown size={12} />
                        </button>
                      </div>
                      {index > 0 && (
                        <button
                          type="button"
                          disabled={isAnyActionBusy}
                          onClick={() => handleMoveInQueue(index, 0)}
                          title="Make Next #1"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-gold/40 text-[11px] text-gold hover:bg-gold/10 transition-colors disabled:opacity-30"
                        >
                          <ArrowUpToLine size={11} /> #1
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {upcomingQueue.length > 5 && (
                <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-surface-secondary/40 border border-border">
                  <span className="text-xs text-txt-secondary">
                    Bring any waiting player to Next #1:
                  </span>
                  <select
                    value={jumpPlayerId}
                    onChange={(e) => setJumpPlayerId(e.target.value)}
                    className="flex-1 min-w-[200px] px-3 py-2 bg-surface-secondary border border-border rounded-lg text-xs text-txt-primary focus:outline-none focus:border-gold"
                  >
                    <option value="">Select player further in queue...</option>
                    {upcomingQueue.slice(5).map((p, idx) => (
                      <option key={p.id} value={p.id}>
                        #{idx + 6} · {p.name} ({p.role})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!jumpPlayerId || isAnyActionBusy}
                    onClick={() => handleBringToFront(jumpPlayerId)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs border border-gold/50 text-gold hover:bg-gold/10 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <ArrowUpToLine size={13} /> Move to #1
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Optional: Re-queue Deferred / Unsold Players back into Same Round */}
          <div className="mt-4 rounded-xl bg-surface-secondary/40 border border-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <p className="text-xs font-semibold text-gold uppercase tracking-wider flex items-center gap-1.5">
                  <RotateCcw size={13} /> Re-queue Unsold Player Into Active Round (Admin Option)
                </p>
                <p className="text-[11px] text-txt-secondary mt-0.5">
                  By default, unsold players wait for Round 5. Use this option whenever you want to bring an unsold player back into {roundInfo.shortTitle} immediately.
                </p>
              </div>
              {wentUnsoldInCurrentRound.length > 0 && (
                <button
                  type="button"
                  disabled={isAnyActionBusy}
                  onClick={handleRequeueAllUnsoldInRound}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-gold/50 text-gold hover:bg-gold/10 rounded-lg transition-colors disabled:opacity-50 shrink-0"
                >
                  <RotateCcw size={12} /> Re-queue All Unsold in Round ({wentUnsoldInCurrentRound.length})
                </button>
              )}
            </div>

            {deferredUnsoldPlayers.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={requeuePlayerId}
                  onChange={(e) => setRequeuePlayerId(e.target.value)}
                  className="flex-1 min-w-[220px] px-3 py-2 bg-surface-secondary border border-border rounded-lg text-xs text-txt-primary focus:outline-none focus:border-gold"
                >
                  <option value="">Select an unsold player to re-queue...</option>
                  {deferredUnsoldPlayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.role}) — Went Unsold in R{p.auction_round ?? 1}
                    </option>
                  ))}
                </select>
                <select
                  value={requeuePlacement}
                  onChange={(e) =>
                    setRequeuePlacement(e.target.value as "end" | "front")
                  }
                  className="px-3 py-2 bg-surface-secondary border border-border rounded-lg text-xs text-txt-primary focus:outline-none focus:border-gold"
                >
                  <option value="end">Place at End of Round</option>
                  <option value="front">Place as Next #1</option>
                </select>
                <button
                  type="button"
                  disabled={!requeuePlayerId || isAnyActionBusy}
                  onClick={handleRequeueUnsoldPlayer}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs bg-gold hover:bg-gold-dim text-surface-primary font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RotateCcw size={13} /> Re-queue Player
                </button>
              </div>
            ) : (
              <p className="text-xs text-txt-secondary">
                No deferred unsold players yet. Any player marked UNSOLD during this round will appear here for optional re-queueing.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Team Selector */}
      <section className="bg-surface-card border border-border rounded-xl p-6">
        <h2 className="font-display text-2xl text-gold tracking-wider mb-1">
          TEAM MANAGEMENT
        </h2>
        <p className="text-sm text-txt-secondary mb-4">
          Inspect squads, adjust remaining budgets, assign unsold players, correct mistakes, or release players with a 70% refund. Changes sync automatically to live screens.
        </p>

        <label className="block text-sm text-txt-secondary mb-2">
          Select Team
        </label>
        <select
          value={selectedTeamId}
          onChange={(e) => onSelectTeam(e.target.value)}
          className="w-full px-3 py-3 bg-surface-secondary border border-border rounded-lg text-txt-primary focus:outline-none focus:border-gold"
        >
          <option value="">Select a team</option>
          {teams.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </select>
      </section>

      {/* Selected Team Summary & Roster */}
      {selectedTeam && (
        <>
          <section className="bg-surface-card border border-border rounded-xl p-6">
            <div className="flex items-center justify-between flex-wrap gap-4 mb-5">
              <div className="flex items-center gap-3">
                <div
                  className="w-2.5 h-10 rounded-full shrink-0"
                  style={{ backgroundColor: selectedTeam.primary_color }}
                />
                <TeamLogo
                  src={selectedTeam.logo_url}
                  name={selectedTeam.name}
                  color={selectedTeam.primary_color}
                  size="lg"
                />
                <div>
                  <h3 className="font-display text-2xl tracking-wider text-txt-primary">
                    {selectedTeam.name}
                  </h3>
                  <p className="text-sm text-txt-secondary">
                    {teamRoster.length}
                    {settings ? ` / ${settings.max_players_per_team}` : ""} players in squad
                    {selectedTeam.captain_name
                      ? ` · Captain: ${selectedTeam.captain_name}`
                      : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => {
                  const sheet = buildTeamSheetData(selectedTeam, players);
                  const sortedIdx = [...teams]
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .findIndex((t) => t.id === selectedTeam.id);
                  exportTeamSheet(sheet, Math.max(0, sortedIdx), teams.length);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-gold/40 text-gold hover:bg-gold/10 text-xs font-medium transition-colors disabled:opacity-50"
              >
                <Download size={14} />
                {downloadingTeamId === selectedTeam.id
                  ? "Preparing PDF..."
                  : "Download Team Sheet (PDF)"}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
              <div className="p-4 rounded-lg bg-surface-secondary/60 border border-border">
                <p className="text-xs uppercase tracking-wider text-txt-secondary">
                  Remaining Budget
                </p>
                <p className="font-mono text-2xl text-gold mt-1">
                  {formatPrice(selectedTeam.budget_remaining)}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-surface-secondary/60 border border-border">
                <p className="text-xs uppercase tracking-wider text-txt-secondary">
                  Total Budget
                </p>
                <p className="font-mono text-2xl text-txt-primary mt-1">
                  {formatPrice(selectedTeam.budget)}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-surface-secondary/60 border border-border">
                <p className="text-xs uppercase tracking-wider text-txt-secondary">
                  Total Spent
                </p>
                <p className="font-mono text-2xl text-txt-primary mt-1">
                  {formatPrice(teamSpent)}
                </p>
              </div>
            </div>

            {/* Adjust Remaining Budget */}
            <div className="border-t border-border pt-5">
              <h4 className="font-display text-lg tracking-wider mb-1">
                ADJUST REMAINING BUDGET
              </h4>
              <p className="text-xs text-txt-secondary mb-3">
                Increase or decrease {selectedTeam.name}&apos;s remaining purse directly.
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[180px]">
                  <label className="block text-xs text-txt-secondary mb-1">
                    Adjustment Amount
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={budgetDelta || ""}
                    onChange={(e) => setBudgetDelta(Number(e.target.value))}
                    placeholder="Enter amount (e.g. 10000)"
                    className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold"
                  />
                </div>
                <button
                  type="button"
                  disabled={isAnyActionBusy || !budgetDelta || budgetDelta <= 0}
                  onClick={() => handleAdjustBudget(1)}
                  className="px-4 py-2 text-sm bg-accent-green/15 text-accent-green border border-accent-green/40 rounded-lg hover:bg-accent-green/25 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  + Increase Budget
                </button>
                <button
                  type="button"
                  disabled={
                    isAnyActionBusy ||
                    !budgetDelta ||
                    budgetDelta <= 0 ||
                    selectedTeam.budget_remaining - Math.round(budgetDelta) < 0
                  }
                  onClick={() => handleAdjustBudget(-1)}
                  className="px-4 py-2 text-sm bg-red-500/10 text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  - Decrease Budget
                </button>
              </div>
            </div>
          </section>

          {/* Add Unsold Player Manually */}
          <section className="bg-surface-card border border-border rounded-xl p-6">
            <h3 className="font-display text-xl tracking-wider mb-1">
              ADD UNSOLD PLAYER TO TEAM
            </h3>
            <p className="text-sm text-txt-secondary mb-4">
              Manually assign an unsold player to {selectedTeam.name} and deduct the assigned price from their remaining budget.
            </p>

            {unsoldAssignablePlayers.length === 0 ? (
              <p className="text-sm text-txt-secondary">
                No unsold players available to assign.
              </p>
            ) : (
              <form onSubmit={handleAssignUnsoldPlayer} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                <div>
                  <label className="block text-xs text-txt-secondary mb-1.5">
                    Unsold Player
                  </label>
                  <select
                    value={assignPlayerId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setAssignPlayerId(nextId);
                      const chosen = unsoldAssignablePlayers.find((p) => p.id === nextId);
                      setAssignPrice(chosen?.base_price ?? 0);
                    }}
                    className="w-full px-3 py-2.5 bg-surface-secondary border border-border rounded-lg text-sm text-txt-primary focus:outline-none focus:border-gold"
                  >
                    <option value="">Select an unsold player</option>
                    {unsoldAssignablePlayers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.role}) — Base {formatPrice(p.base_price)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-txt-secondary mb-1.5">
                    Assigned Price
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={assignPlayerId ? assignPrice : ""}
                    onChange={(e) => setAssignPrice(Number(e.target.value))}
                    placeholder="Price"
                    disabled={!assignPlayerId}
                    className="w-full px-3 py-2.5 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold disabled:opacity-50"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!assignPlayerId || isAnyActionBusy}
                  className="px-4 py-2.5 bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {assigning ? "ASSIGNING..." : "ASSIGN PLAYER"}
                </button>
              </form>
            )}
          </section>

          <section className="bg-surface-card border border-border rounded-xl p-6">
            <h3 className="font-display text-xl tracking-wider mb-4">
              TEAM ROSTER ({teamRoster.length})
            </h3>

            {teamRoster.length === 0 ? (
              <p className="text-txt-secondary text-sm">
                No players currently assigned to this team.
              </p>
            ) : (
              <div className="space-y-3">
                {teamRoster.map((player) => {
                  const soldPrice = player.sold_price ?? 0;
                  const refundPreview = Math.round(soldPrice * 0.7);
                  const isReleasing = releasingPlayerId === player.id;
                  const isEditing = editingRosterId === player.id;

                  return (
                    <div
                      key={player.id}
                      className="border border-border rounded-lg p-3 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-3 min-w-0">
                          <PlayerPhoto
                            src={player.photo_url}
                            alt={player.name}
                            className="w-10 h-10 rounded-lg border border-border shrink-0"
                            iconSize={18}
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-txt-primary truncate">
                              {player.name}
                            </p>
                            <p className="text-xs text-txt-secondary">
                              {player.role}
                              {player.country ? ` · ${player.country}` : ""}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 flex-wrap">
                          <div className="text-right">
                            <p className="font-mono text-gold text-sm">
                              {formatPrice(soldPrice)}
                            </p>
                            <p className="text-[11px] text-txt-secondary">
                              70% refund: {formatPrice(refundPreview)}
                            </p>
                          </div>

                          <button
                            type="button"
                            disabled={isAnyActionBusy}
                            onClick={() => startEditingAssignment(player)}
                            className="px-3 py-1.5 text-sm border border-border text-txt-secondary hover:border-gold hover:text-gold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {isEditing ? "Cancel" : "Correct / Reassign"}
                          </button>

                          <button
                            type="button"
                            disabled={isAnyActionBusy}
                            onClick={() => handleReleasePlayer(player)}
                            className="px-3 py-1.5 text-sm bg-red-500/10 text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {isReleasing ? "Releasing..." : "Remove"}
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="pt-3 border-t border-border/60 grid grid-cols-1 md:grid-cols-3 gap-3 items-end bg-surface-secondary/30 p-3 rounded-lg">
                          <div>
                            <label className="block text-xs text-txt-secondary mb-1">
                              Assign to Team
                            </label>
                            <select
                              value={reassignTeamId}
                              onChange={(e) => setReassignTeamId(e.target.value)}
                              className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm text-txt-primary focus:outline-none focus:border-gold"
                            >
                              {teams.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name} ({formatPrice(t.budget_remaining)} left)
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs text-txt-secondary mb-1">
                              Corrected Sold Price
                            </label>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={reassignPrice}
                              onChange={(e) => setReassignPrice(Number(e.target.value))}
                              className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={isAnyActionBusy}
                            onClick={() => handleSaveReassignment(player)}
                            className="px-4 py-2 bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {savingReassign ? "SAVING..." : "SAVE CORRECTION"}
                          </button>
                          <p className="md:col-span-3 text-xs text-txt-secondary">
                            Mistake correction refunds 100% ({formatPrice(soldPrice)}) back to {selectedTeam.name} and charges {formatPrice(Math.max(0, Math.round(Number.isFinite(reassignPrice) ? reassignPrice : 0)))} to the assigned team.
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
