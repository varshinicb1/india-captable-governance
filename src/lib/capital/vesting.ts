/**
 * ESOP vesting: time-based schedules with an optional cliff, vesting monthly, quarterly or yearly.
 * Companies Act Rule 12(6) of the Share Capital Rules: at least one year between grant and vesting,
 * so a cliff under 12 months is flagged.
 */
export interface VestingSchedule {
  startDate: string;
  totalMonths: number;
  cliffMonths: number;
  frequencyMonths: 1 | 3 | 12;
}

export const DEFAULT_SCHEDULE: Omit<VestingSchedule, "startDate"> = { totalMonths: 48, cliffMonths: 12, frequencyMonths: 1 };

function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number) as [number, number, number];
  const total = (m - 1) + months;
  const year = y + Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(d, last))).toISOString().slice(0, 10);
}

const monthsBetween = (from: string, to: string) => {
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
  return (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
};

export interface VestingStatus {
  vestedAsOf: number;
  unvested: number;
  pctVested: number;
  cliffDate: string;
  fullyVestedOn: string;
  nextVestDate: string | null;
  nextVestUnits: number;
  warnings: string[];
}

export function vestingStatus(granted: number, s: VestingSchedule, today: string): VestingStatus {
  const total = Math.max(1, s.totalMonths);
  const freq = s.frequencyMonths;
  const cliffDate = addMonths(s.startDate, s.cliffMonths);
  const fullyVestedOn = addMonths(s.startDate, total);
  const vestedAt = (months: number) => {
    if (months < s.cliffMonths) return 0;
    const stepped = Math.min(total, Math.floor(months / freq) * freq);
    return Math.floor((granted * stepped) / total);
  };
  const elapsed = today < s.startDate ? -1 : monthsBetween(s.startDate, today);
  const vestedAsOf = elapsed < 0 ? 0 : vestedAt(elapsed);
  let nextVestDate: string | null = null;
  let nextVestUnits = 0;
  if (vestedAsOf < granted) {
    for (let m = Math.max(0, elapsed + 1); m <= total; m += 1) {
      const v = vestedAt(m);
      if (v > vestedAsOf) {
        nextVestDate = addMonths(s.startDate, m);
        nextVestUnits = v - vestedAsOf;
        break;
      }
    }
  }
  const warnings: string[] = [];
  if (s.cliffMonths < 12) warnings.push("Indian law needs at least 1 year between grant and first vesting (Rule 12(6)).");
  return {
    vestedAsOf,
    unvested: granted - vestedAsOf,
    pctVested: Math.round((vestedAsOf / Math.max(1, granted)) * 1000) / 10,
    cliffDate,
    fullyVestedOn,
    nextVestDate,
    nextVestUnits,
    warnings,
  };
}


export interface GrantInput {
  holder: string;
  series: string;
  granted: number;
  recordedVested: number;
  issueDate: string | null;
}

export interface GrantVesting extends GrantInput, VestingStatus {
  schedule: VestingSchedule;
  custom: boolean;
  drift: number;
}

/** Every option grant with its schedule (custom if recorded, else 4 years with a 1-year cliff from the grant date). */
export function grantVesting(
  grants: GrantInput[],
  custom: { holder: string; series: string; schedule: VestingSchedule }[],
  today: string,
): GrantVesting[] {
  const key = (h: string, s: string) => `${h.trim().toLowerCase()}|${s}`;
  const byKey = new Map(custom.map((c) => [key(c.holder, c.series), c.schedule]));
  return grants.map((g) => {
    const own = byKey.get(key(g.holder, g.series));
    const schedule = own ?? { ...DEFAULT_SCHEDULE, startDate: g.issueDate ?? today };
    const st = vestingStatus(g.granted, schedule, today);
    return { ...g, ...st, schedule, custom: Boolean(own), drift: st.vestedAsOf - g.recordedVested };
  });
}
