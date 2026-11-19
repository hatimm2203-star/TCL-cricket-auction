    for (const team of teams) {
      await supabase.from("teams").update({ budget_remaining: team.budget }).eq("id", team.id);
    }
    await supabase.from("auction_state").update({
      current_player_id: null,
      status: "setup",
      current_highest_bid: 0,
      current_highest_team_id: null,
      timer_expires_at: null,
      current_round: 1,
    }).eq("id", 1);
    await supabase.from("app_config").update({ value: "false" }).eq("key", "auction_locked");
    toast.success("Auction has been fully reset");
    onRefresh();
  };

  const updatePasscode = async (key: string, value: string) => {
    if (!value.trim()) return;
    await supabase.from("app_config").update({ value: value.trim() }).eq("key", key);
    toast.success("Passcode updated");
  };

  return (
    <div className="space-y-8 max-w-2xl">
      {/* Auction Parameters */}
      <section className="bg-surface-card border border-border rounded-xl p-6">
        <h3 className="font-display text-xl tracking-wider mb-6">AUCTION PARAMETERS</h3>
        <div className="grid grid-cols-2 gap-5">
          <Field label={`Bid Increment (${formatPrice(bidIncrement)})`}>
            <input type="number" value={bidIncrement} onChange={(e) => setBidIncrement(Number(e.target.value))} min={1} step={1} className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold" />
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
          <Field label={`Default Base Price (${formatPrice(defaultBase)})`}>
            <input type="number" value={defaultBase} onChange={(e) => setDefaultBase(Number(e.target.value))} min={0} step={1} className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold" />
          </Field>
          <div className="col-span-2 space-y-4">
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

      {/* Passcode Management */}
      <section className="bg-surface-card border border-border rounded-xl p-6">
        <h3 className="font-display text-xl tracking-wider mb-6">PASSCODES</h3>
        <div className="space-y-4">
          <div className="flex gap-3 items-end">
            <div className="flex-1">
              <Field label="Admin Passcode">
                <input value={adminPass} onChange={(e) => setAdminPass(e.target.value)} placeholder="New passcode" className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold" />
              </Field>
            </div>
            <button onClick={() => { updatePasscode("admin_passcode", adminPass); setAdminPass(""); }} disabled={!adminPass.trim()} className="px-4 py-2 border border-border rounded-lg text-sm hover:border-gold hover:text-gold transition-colors disabled:opacity-50">Update</button>
          </div>
          <div className="flex gap-3 items-end">
            <div className="flex-1">
              <Field label="Auctioneer Passcode">
                <input value={auctioneerPass} onChange={(e) => setAuctioneerPass(e.target.value)} placeholder="New passcode" className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold" />
              </Field>
            </div>
            <button onClick={() => { updatePasscode("auctioneer_passcode", auctioneerPass); setAuctioneerPass(""); }} disabled={!auctioneerPass.trim()} className="px-4 py-2 border border-border rounded-lg text-sm hover:border-gold hover:text-gold transition-colors disabled:opacity-50">Update</button>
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
          <button onClick={handleReset} className="px-6 py-3 bg-accent-red/20 border border-accent-red/50 text-accent-red hover:bg-accent-red/30 font-display tracking-wider rounded-lg transition-colors">
            RESET ENTIRE AUCTION
          </button>
        </div>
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
  players, teams, auctionState,
}: {
  players: Player[];
  teams: Team[];
  auctionState: AuctionState | null;
}) {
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
        <h3 className="font-display text-xl tracking-wider mb-4">TEAMS</h3>
        <div className="grid gap-4 md:grid-cols-2">
          {teams.map((team) => {
            const squad = teamSquads.get(team.id) ?? [];
            const spent = team.budget - team.budget_remaining;
            const pct = team.budget > 0 ? (spent / team.budget) * 100 : 0;

            return (
              <div key={team.id} className="bg-surface-card border border-border rounded-xl p-4">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-3 h-8 rounded-full" style={{ backgroundColor: team.primary_color }} />
                  <div>
                    <h4 className="font-medium">{team.name}</h4>
                    <p className="text-xs text-txt-secondary">{squad.length} players | Spent: {formatPrice(spent)}</p>
                  </div>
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
