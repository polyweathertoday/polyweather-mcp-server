// Trims the free /api/pub/{icao} payload (the website's full dashboard object)
// to what an assistant needs, which keeps token use low. Website-only fields
// (early wethr.net copies, the metro index, the runway curve's locked tail)
// are dropped.

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const cToF = (c: number | null): number | null => (c == null ? null : Math.round(((c * 9) / 5 + 32) * 10) / 10);

function meanOfEnds(ends: unknown): number | null {
  if (!isObj(ends)) return null;
  const v = Object.values(ends).filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
}

export function summarizePublic(icao: string, raw: unknown): Obj {
  if (!isObj(raw)) return { icao, data: null };

  // NWS climate stations (KNYC, KMDW, KDFW) come back as { icao, station, index }.
  if (isObj(raw.station)) {
    const st = raw.station;
    const latest = Array.isArray(st.latest) ? st.latest : null;
    const lc = latest ? num(latest[1]) : null;
    return {
      icao,
      kind: "nws_climate_station",
      latest_metar: latest ? { at: str(latest[0]), temp_c: lc, temp_f: cToF(lc), raw: str(latest[2]) } : null,
      six_hour_groups: Array.isArray(st.six)
        ? st.six.filter(Array.isArray).map((g) => ({ at: str(g[0]), max_c: num(g[1]), min_c: num(g[2]) }))
        : [],
      twenty_four_hour_group: Array.isArray(st.h24) ? { at: str(st.h24[0]), max_c: num(st.h24[1]), min_c: num(st.h24[2]) } : null,
      generated_at: str(raw.generated_at),
    };
  }

  const metars = (Array.isArray(raw.metars) ? raw.metars : [])
    .filter((m): m is Obj => isObj(m) && m.source !== "wethr")
    .slice(0, 6)
    .map((m) => ({ at: str(m._at), temp_c: num(m.temperature_c), raw: str(m.raw_ob) }));

  const runwayRows = Array.isArray(raw.runway_minutes) ? raw.runway_minutes.filter(isObj) : [];
  const freshestOpen = runwayRows.find((r) => !r.locked && isObj(r.ends));
  const dh = isObj(raw.daily_high) ? raw.daily_high : null;
  const yday = isObj(raw.yesterday) ? raw.yesterday : null;

  return {
    icao,
    kind: "airport",
    latest_metar_temp_c: metars[0]?.temp_c ?? null,
    metars,
    daily_high_c: dh ? num(dh.temperature_c) : null,
    daily_high_at: dh ? str(dh._at) : null,
    yesterday_high_c: yday ? num(yday.high) : null,
    conditions: raw.current_conditions ?? null,
    runway_sensor: freshestOpen
      ? { at: str(freshestOpen._at), mean_c: meanOfEnds(freshestOpen.ends), held_back_minutes: num(raw.locked_window_minutes) }
      : null,
  };
}
