"""CoryxLab snapshot updater.

Fetches OKX public candles (no API key), computes strategy indicator
values, and writes snapshot.json. Output contains indicator values only:
no account amounts, quantities, or strategy parameters/thresholds.
Also fetches Yahoo Finance 1H candles for the Intraday Pulse symbols
(stock / fx / copper / bench; precious metals are fetched live in the
browser from OKX spot-index perps) into the "pulse" key of the same file, so
the hourly workflow only has to commit snapshot.json. Pulse fetching is
fail-safe per symbol: a failed symbol keeps its previous snapshot entry,
and a Yahoo outage never blocks the OKX part from being written.
Run hourly by GitHub Actions; also runnable locally: python3 scripts/update_snapshot.py
"""
import json, math, os, time, urllib.error, urllib.parse, urllib.request, datetime, pathlib

UA = {"User-Agent": "Mozilla/5.0"}

def fetch(bar, pages=1):
    rows, after = [], None
    for _ in range(pages):
        url = f"https://www.okx.com/api/v5/market/history-candles?instId=BTC-USDT-SWAP&bar={bar}&limit=300"
        if after:
            url += f"&after={after}"
        req = urllib.request.Request(url, headers=UA)
        with urllib.request.urlopen(req, timeout=30) as r:
            data = json.load(r)["data"]
        if not data:
            break
        rows += data
        after = data[-1][0]
    return [x for x in rows if x[8] == "1"][::-1]  # closed candles, oldest first

def mean(a): return sum(a) / len(a)
def sd(a):  # sample std, matches pandas rolling std used by the strategies
    m = mean(a); return math.sqrt(sum((x - m) ** 2 for x in a) / (len(a) - 1))
def ema(a, n):
    k = 2 / (n + 1); e = a[0]; out = []
    for v in a:
        e = v * k + e * (1 - k); out.append(e)
    return out
def wilder(a, n):
    e = a[0]; out = []
    for v in a:
        e = v / n + e * (1 - 1 / n); out.append(e)
    return out

def main():
    daily = fetch("1D", 1)
    h1 = fetch("1H", 5)
    dc = [float(x[4]) for x in daily]
    last = dc[-1]
    moms = [last / dc[-1 - n] - 1 for n in (14, 30, 60)]
    votes = [1.0 if m > 0 else -1.0 for m in moms]
    ens = mean(votes)
    def er_at(i):
        return abs(dc[i] - dc[i - 20]) / sum(abs(dc[j] - dc[j - 1]) for j in range(i - 19, i + 1))
    def rv_at(i):
        return sd([dc[j] / dc[j - 1] - 1 for j in range(i - 44, i + 1)]) * math.sqrt(365)
    er, rv = er_at(len(dc) - 1), rv_at(len(dc) - 1)
    base = ens if ens >= 0 else ens * 0.5
    quality = 0.5 if er < 0.20 else 1.0
    sizing = min(0.25 / rv, 1.25)
    er_ind = {
        "price": last, "votes": votes, "moms": moms, "ens": ens, "er": er, "rv": rv,
        "target": base * quality * sizing,
        "er_series": [round(er_at(len(dc) - 90 + i), 3) for i in range(90)],
        "rv_series": [round(rv_at(len(dc) - 90 + i), 3) for i in range(90)],
    }
    c = [float(x[4]) for x in h1]
    hi = [float(x[2]) for x in h1]; lo = [float(x[3]) for x in h1]
    lc = c[-1]
    m20, sd20 = mean(c[-20:]), sd(c[-20:])
    pctb = (lc - (m20 - 2 * sd20)) / (4 * sd20)
    ef, es = ema(c, 240), ema(c, 960)
    tr = [hi[0] - lo[0]] + [max(hi[i] - lo[i], abs(hi[i] - c[i - 1]), abs(lo[i] - c[i - 1])) for i in range(1, len(c))]
    atr_s = wilder(tr, 14)
    upm = [0] + [max(hi[i] - hi[i - 1], 0) for i in range(1, len(c))]
    dnm = [0] + [max(lo[i - 1] - lo[i], 0) for i in range(1, len(c))]
    pdi = [100 * v / atr_s[i] for i, v in enumerate(wilder(upm, 14))]
    mdi = [100 * v / atr_s[i] for i, v in enumerate(wilder(dnm, 14))]
    dx = [100 * abs(pdi[i] - mdi[i]) / (pdi[i] + mdi[i] or 1) for i in range(len(c))]
    adx_s = wilder(dx, 14)
    h1_ind = {
        "price": lc, "pctb": pctb, "ef_dist": lc / ef[-1] - 1, "es_dist": lc / es[-1] - 1,
        "roc": lc / c[-13] - 1, "atr_pct": atr_s[-1] / lc,
        "adx": adx_s[-1], "pdi": pdi[-1], "mdi": mdi[-1],
        "adx_series": [round(v, 1) for v in adx_s[-168::4]],
    }
    path = pathlib.Path(__file__).resolve().parent.parent / "snapshot.json"
    old = {}
    try:
        old = json.loads(path.read_text())
    except Exception:
        old = {}
    try:
        pulse = build_pulse(old.get("pulse"))
    except Exception as e:  # Yahoo trouble must never block the OKX snapshot
        print("pulse: unexpected failure, keeping previous pulse data:", e)
        pulse = old.get("pulse") or empty_pulse()
    out = {
        "updated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "source": "OKX public candles",
        "er_ind": er_ind, "h1_ind": h1_ind,
        "model": {"er": simulate_er(daily), "h1": simulate_h1(h1)},
        "pulse": pulse,
    }
    # Compact separators: pulse holds ~45k candles, indenting would
    # multiply the file size several times over.
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    os.replace(tmp, path)
    print("snapshot updated:", out["updated_at"], "ER", round(er, 3), "ADX", round(adx_s[-1], 1),
          "size", path.stat().st_size, "bytes")


# ---- Theoretical model portfolio (forward simulation, no account data) ----
ER_START = "2026-12-16"          # daily strategy live start (Taipei date)
H1_START_UTC = "2026-12-17T10:00:00+00:00"  # 1H strategy live start 18:00 Taipei
COST = 0.0007                    # modeled cost per unit turnover / per side

def simulate_er(daily):
    dc = [float(x[4]) for x in daily]
    dates = [datetime.datetime.fromtimestamp(int(x[0]) / 1000, datetime.timezone.utc)
             .astimezone(datetime.timezone(datetime.timedelta(hours=8))).strftime("%Y-%m-%d")
             for x in daily]
    def er_at(i):
        return abs(dc[i] - dc[i - 20]) / sum(abs(dc[j] - dc[j - 1]) for j in range(i - 19, i + 1))
    def rv_at(i):
        return sd([dc[j] / dc[j - 1] - 1 for j in range(i - 44, i + 1)]) * math.sqrt(365)
    pos, equity, records = 0.0, 100.0, []
    start_i = next(i for i, d in enumerate(dates) if d >= ER_START)
    for i in range(start_i, len(dc)):
        if i > start_i:  # return earned by position set at previous close
            equity *= 1 + pos * (dc[i] / dc[i - 1] - 1)
        moms = [dc[i] / dc[i - n] - 1 for n in (14, 30, 60)]
        ens = mean([1.0 if m > 0 else -1.0 for m in moms])
        base = ens if ens >= 0 else ens * 0.5
        quality = 0.5 if er_at(i) < 0.20 else 1.0
        target = base * quality * min(0.25 / rv_at(i), 1.25)
        if abs(target - pos) >= 0.15:
            equity *= 1 - abs(target - pos) * COST
            records.append({"date": dates[i], "action": "調倉",
                            "from_pct": round(pos * 100, 1), "to_pct": round(target * 100, 1),
                            "price": dc[i]})
            pos = target
    return {"position_pct": round(pos * 100, 1), "equity_index": round(equity, 2),
            "records": records, "since": ER_START}

def simulate_h1(h1):
    start = datetime.datetime.fromisoformat(H1_START_UTC).timestamp()
    c = [float(x[4]) for x in h1]; o = [float(x[1]) for x in h1]
    hi = [float(x[2]) for x in h1]; lo = [float(x[3]) for x in h1]
    ts = [int(x[0]) / 1000 for x in h1]
    ef, es = ema(c, 240), ema(c, 960)
    tr = [hi[0] - lo[0]] + [max(hi[i] - lo[i], abs(hi[i] - c[i - 1]), abs(lo[i] - c[i - 1])) for i in range(1, len(c))]
    atr_s = wilder(tr, 14)
    upm = [0] + [max(hi[i] - hi[i - 1], 0) for i in range(1, len(c))]
    dnm = [0] + [max(lo[i - 1] - lo[i], 0) for i in range(1, len(c))]
    pdi = [100 * v / atr_s[i] for i, v in enumerate(wilder(upm, 14))]
    mdi = [100 * v / atr_s[i] for i, v in enumerate(wilder(dnm, 14))]
    adx_s = wilder([100 * abs(pdi[i] - mdi[i]) / (pdi[i] + mdi[i] or 1) for i in range(len(c))], 14)
    equity, pos, records = 100.0, None, []
    def fmt(t):
        return datetime.datetime.fromtimestamp(t, datetime.timezone.utc) \
            .astimezone(datetime.timezone(datetime.timedelta(hours=8))).strftime("%Y-%m-%d %H:%M")
    for i in range(len(c)):
        if ts[i] < start:
            continue
        if pos:  # exit checks on this bar
            side, entry, sl, tp, entry_i, risk = pos
            exit_price = reason = None
            if side > 0:
                if lo[i] <= sl: exit_price, reason = min(o[i], sl), "SL"
                elif hi[i] >= tp: exit_price, reason = max(o[i], tp), "TP"
            else:
                if hi[i] >= sl: exit_price, reason = max(o[i], sl), "SL"
                elif lo[i] <= tp: exit_price, reason = min(o[i], tp), "TP"
            if exit_price is None and i - entry_i >= 72:
                exit_price, reason = c[i], "TIME"
            if exit_price is not None:
                dist = abs(entry - sl)
                r_net = side * (exit_price - entry) / dist - 2 * COST * entry / dist
                equity *= 1 + r_net * risk
                records.append({"entry_time": fmt(ts[entry_i]), "exit_time": fmt(ts[i]),
                                "side": "多" if side > 0 else "空", "entry": round(entry, 1),
                                "exit": round(exit_price, 1), "reason": reason,
                                "r": round(r_net, 2), "pnl_pct": round(r_net * risk * 100, 2)})
                pos = None
                continue
        if not pos and i + 1 < len(c):  # signal at close, entry next open (only if next bar exists)
            m20, sd20 = mean(c[i - 19:i + 1]), sd(c[i - 19:i + 1])
            roc = c[i] / c[i - 12] - 1
            side = 0
            if c[i] > m20 + 2 * sd20 and c[i] > ef[i] and c[i] > es[i] and roc > 0.01: side = 1
            elif c[i] < m20 - 2 * sd20 and c[i] < ef[i] and c[i] < es[i] and roc < -0.01: side = -1
            if side:
                entry = o[i + 1]
                dist = 3 * atr_s[i]
                risk = 0.0045 if adx_s[i] <= 30 else 0.0090 if adx_s[i] <= 40 else 0.0160
                pos = (side, entry, entry - side * dist, entry + side * 2 * dist, i + 1, risk)
    open_pos = None
    if pos:
        side, entry, sl, tp, entry_i, risk = pos
        dist = abs(entry - sl)
        open_pos = {"side": "多" if side > 0 else "空", "entry_time": fmt(ts[entry_i]),
                    "entry": round(entry, 1), "sl": round(sl, 1), "tp": round(tp, 1),
                    "unrealized_r": round(side * (c[-1] - entry) / dist, 2),
                    "risk_pct": round(risk * 100, 2)}
    return {"position": open_pos, "equity_index": round(equity, 2),
            "records": records, "since": "2026-12-17 18:00"}

# ---- Intraday Pulse: Yahoo Finance 1H candles (stock / fx / metal) ----
# Website contract: pulse.symbols.<category>.<key> =
#   {"name": str, "candles": [[ts_ms, open, high, low, close, vol], ...],
#    "last": latest price, "updated": epoch ms of that symbol's data}
# Candles are closed bars only, oldest first, at most PULSE_MAX_CANDLES.
PULSE_SOURCE = "Yahoo Finance 1H 快照（GitHub Actions 每小時更新，免費排程可能延遲數小時；貴金屬 XAU/XAG/XPT/XPD 由網站即時抓 OKX 現貨指數永續，銅 HG 為 Yahoo HG=F 期貨快照）"
PULSE_MAX_CANDLES = 700  # verified: open positions identical vs 1000, smaller download
PULSE_MIN_CANDLES = 100  # fewer than this counts as a failed fetch
YAHOO_UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                           "AppleWebKit/537.36 (KHTML, like Gecko) "
                           "Chrome/124.0.0.0 Safari/537.36",
            "Accept": "application/json"}
# (key, Yahoo symbol, display name, price decimals)
PULSE_CATEGORIES = [
    ("stock", [(s, s, s, 4) for s in (
        "SPY QQQ DIA IWM NVDA TSLA AAPL MSFT AMZN META GOOGL AMD AVGO "
        "COST NFLX PLTR COIN MSTR MU CRM ORCL JPM V MA UNH").split()]),
    ("fx", [(s, s + "=X", s, 6) for s in (
        "EURUSD GBPUSD USDJPY AUDUSD USDCAD USDCHF NZDUSD EURGBP "
        "EURJPY GBPJPY AUDJPY CADJPY CHFJPY EURAUD").split()]),
    # Metals XAU/XAG/XPT/XPD are fetched live in the browser from OKX
    # spot-index perps (XAU-USDT-SWAP etc.) to align with spot quotes;
    # Yahoo spot symbols (XAUUSD=X etc.) return 404 on the chart API
    # (tested 2026-12-23). Copper has no spot equivalent: futures snapshot.
    ("metal", [("HG", "HG=F", "銅 HG", 4)]),
    ("bench", [("DXY", "DX-Y.NYB", "美元指數 DXY", 4)]),
]

def empty_pulse():
    return {"updated": 0, "source": PULSE_SOURCE,
            "symbols": {cat: {} for cat, _ in PULSE_CATEGORIES}}

def fetch_yahoo_chart(yahoo_symbol):
    """One retry (on the alternate Yahoo host) after a short wait."""
    path = urllib.parse.quote(yahoo_symbol, safe="")
    last_err = None
    for attempt, host in enumerate(("query1.finance.yahoo.com",
                                    "query2.finance.yahoo.com")):
        url = (f"https://{host}/v8/finance/chart/{path}"
               "?range=1y&interval=60m&includePrePost=false")
        try:
            req = urllib.request.Request(url, headers=YAHOO_UA)
            with urllib.request.urlopen(req, timeout=20) as r:
                data = json.load(r)
            chart = data.get("chart") or {}
            if chart.get("error") or not chart.get("result"):
                raise ValueError(f"Yahoo error payload: {chart.get('error')}")
            return chart["result"][0]
        except Exception as e:
            last_err = e
            if attempt == 0:
                wait = 5.0 if isinstance(e, urllib.error.HTTPError) and e.code == 429 else 2.0
                time.sleep(wait)
    raise last_err

def pulse_entry(key, yahoo_symbol, name, digits):
    result = fetch_yahoo_chart(yahoo_symbol)
    meta = result.get("meta") or {}
    ts_list = result.get("timestamp") or []
    quote = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    rows = []
    for i, ts in enumerate(ts_list):
        o, h, l, c = (quote.get(k, [None] * len(ts_list))[i]
                      for k in ("open", "high", "low", "close"))
        if ts is None or None in (o, h, l, c):
            continue
        v = quote.get("volume", [None] * len(ts_list))[i]
        rows.append([int(ts), float(o), float(h), float(l), float(c),
                     int(round(v)) if v else 0])
    if not rows:
        raise ValueError("no candles returned")
    last_price = meta.get("regularMarketPrice") or rows[-1][4]
    updated_ms = int(meta["regularMarketTime"]) * 1000 if meta.get("regularMarketTime") \
        else rows[-1][0] * 1000
    # Yahoo appends a flat snapshot bar (o=h=l=c=last price, vol 0) whose
    # timestamp is the last-trade time, off the hourly grid; drop it.
    if len(rows) >= 2:
        t, o, h, l, c, v = rows[-1]
        if o == h == l == c and v == 0 and t - rows[-2][0] != 3600:
            rows.pop()
    # Keep closed bars only: a bar starting within the last hour is the
    # in-progress bar (conservative for US stocks, whose final bar of the
    # day is 30 minutes; it is kept once a full hour has passed).
    now_s = time.time()
    rows = [r for r in rows if r[0] + 3600 <= now_s]
    # Dedupe by timestamp, oldest first, keep the most recent bars.
    rows = sorted({r[0]: r for r in rows}.values())[-PULSE_MAX_CANDLES:]
    if len(rows) < PULSE_MIN_CANDLES:
        raise ValueError(f"only {len(rows)} closed candles")
    candles = [[t * 1000, round(o, digits), round(h, digits),
                round(l, digits), round(c, digits), v]
               for t, o, h, l, c, v in rows]
    return {"name": name, "candles": candles,
            "last": round(float(last_price), digits), "updated": updated_ms}

def build_pulse(old_pulse):
    old_symbols = (old_pulse or {}).get("symbols") or {}
    # Test hook: CORYXLAB_PULSE_FORCE_FAIL=SPY,XAU forces those symbols to
    # fail, to verify the keep-previous-entry behaviour.
    force_fail = {s.strip() for s in
                  os.environ.get("CORYXLAB_PULSE_FORCE_FAIL", "").split(",") if s.strip()}
    symbols, succeeded, failures = {}, 0, []
    for cat, items in PULSE_CATEGORIES:
        symbols[cat] = {}
        for key, yahoo_symbol, name, digits in items:
            try:
                if key in force_fail or yahoo_symbol in force_fail:
                    raise RuntimeError("forced failure (CORYXLAB_PULSE_FORCE_FAIL)")
                symbols[cat][key] = pulse_entry(key, yahoo_symbol, name, digits)
                succeeded += 1
            except Exception as e:
                failures.append(f"{cat}/{key}: {e}")
                old_entry = (old_symbols.get(cat) or {}).get(key)
                if old_entry:
                    symbols[cat][key] = old_entry
            time.sleep(0.35)  # stay polite; Yahoo rate-limits bursts (429)
    for f in failures:
        print("pulse fetch failed, kept previous entry if any:", f)
    print(f"pulse: {succeeded} symbols updated, {len(failures)} failed")
    if succeeded == 0 and old_pulse:
        return old_pulse  # pulse.updated keeps its old value
    return {"updated": int(time.time() * 1000) if succeeded else 0,
            "source": PULSE_SOURCE, "symbols": symbols}

if __name__ == "__main__":
    main()
