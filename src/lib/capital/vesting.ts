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

/**
 * Whole months from `from` to `to`, counting a month as complete on the same day of the month, or on the
 * last day of a shorter month (a 31 January grant completes a month on 28/29 February), matching addMonths.
 */
const monthsBetween = (from: string, to: string) => {
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
  const lastOfTo = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  return (ty - fy) * 12 + (tm - fm) - (td < Math.min(fd, lastOfTo) ? 1 : 0);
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
    // The last tranche vests at the end of the schedule even when the length isn't a multiple of the frequency.
    if (months >= total) return granted;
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

/**
 * Richer grant terms: milestone (performance) tranches and change-of-control acceleration.
 *
 * - Milestones: a number of options vests when a milestone is met. Rule 12(6) still needs a year between grant
 *   and vesting, so a milestone met earlier vests on the first anniversary of the grant.
 * - Single trigger: on a change of control, `pct` of the still-unvested time-based options vest at once.
 * - Double trigger: they vest only if the employee is also let go (without cause) within `windowMonths`
 *   after the change of control.
 * Acceleration inside the first year is also held back to the first anniversary.
 */
export interface Milestone {
  label: string;
  options: number;
  achievedOn: string | null;
}

export interface Acceleration {
  trigger: "single" | "double";
  pct: number;
  changeOfControlOn: string | null;
  terminatedOn?: string | null;
  windowMonths?: number;
}

export interface GrantTerms {
  /** Options on the time-based schedule. */
  timeOptions: number;
  schedule: VestingSchedule | null;
  milestones: Milestone[];
  acceleration: Acceleration | null;
}

export interface TermsStatus {
  granted: number;
  timeVested: number;
  milestoneVested: number;
  accelerated: number;
  vested: number;
  unvested: number;
  pendingMilestones: Milestone[];
  notes: string[];
}

export function vestingWithTerms(terms: GrantTerms, grantDate: string, today: string): TermsStatus {
  const notes: string[] = [];
  const firstAnniversary = addMonths(grantDate, 12);
  const time = terms.schedule ? vestingStatus(terms.timeOptions, terms.schedule, today) : null;
  const timeVested = terms.schedule ? time!.vestedAsOf : 0;
  let milestoneVested = 0;
  const pending: Milestone[] = [];
  for (const m of terms.milestones) {
    if (!m.achievedOn || m.achievedOn > today) {
      pending.push(m);
      continue;
    }
    const effective = m.achievedOn < firstAnniversary ? firstAnniversary : m.achievedOn;
    if (effective <= today) milestoneVested += m.options;
    else notes.push(`"${m.label}" was met early; its ${m.options.toLocaleString("en-IN")} options vest on ${firstAnniversary} (1-year minimum).`);
  }
  let accelerated = 0;
  const a = terms.acceleration;
  if (a && a.changeOfControlOn && a.changeOfControlOn <= today) {
    let fires: string | null = null;
    if (a.trigger === "single") fires = a.changeOfControlOn;
    else if (a.terminatedOn && a.terminatedOn >= a.changeOfControlOn && a.terminatedOn <= addMonths(a.changeOfControlOn, a.windowMonths ?? 12)) {
      fires = a.terminatedOn;
    }
    if (fires) {
      const effective = fires < firstAnniversary ? firstAnniversary : fires;
      if (effective <= today) {
        // Accelerate the time-based options that had not vested on the trigger date.
        const atTrigger = terms.schedule ? vestingStatus(terms.timeOptions, terms.schedule, fires).vestedAsOf : 0;
        const unvestedAtTrigger = terms.timeOptions - atTrigger;
        const share = Math.min(100, Math.max(0, a.pct)) / 100;
        const jump = Math.floor(unvestedAtTrigger * share + 1e-9);
        // The rest keeps vesting on the schedule, scaled down to the part that was not accelerated.
        const since = Math.floor((timeVested - atTrigger) * (1 - share) + 1e-9);
        accelerated = Math.max(0, Math.min(terms.timeOptions, atTrigger + jump + since) - timeVested);
        notes.push(`${a.trigger === "single" ? "Single" : "Double"}-trigger acceleration applied on ${effective}.`);
      } else {
        notes.push(`Acceleration is held back to ${firstAnniversary} (1-year minimum).`);
      }
    } else if (a.trigger === "double") {
      notes.push("Change of control happened; options accelerate only if the employee is let go within the window.");
    }
  }
  const granted = terms.timeOptions + terms.milestones.reduce((s, m) => s + m.options, 0);
  const vested = Math.min(granted, timeVested + milestoneVested + accelerated);
  return { granted, timeVested, milestoneVested, accelerated, vested, unvested: granted - vested, pendingMilestones: pending, notes };
}
