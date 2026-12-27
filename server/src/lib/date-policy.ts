const IST_TIMEZONE = 'Asia/Kolkata';

/**
 * Returns YYYY-MM-DD in Asia/Kolkata timezone for a given Date.
 */
export function formatIstDate(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Returns day of week (0 = Sunday .. 6 = Saturday) in Asia/Kolkata timezone.
 */
export function getIstDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  // Noon UTC on that date is unambiguously the same calendar day in IST (+05:30 -> 17:30 IST)
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIMEZONE,
    weekday: 'short',
  }).format(dt);
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return map[weekday] ?? 0;
}

function addDaysIst(baseDateStr: string, days: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  return formatIstDate(dt);
}

/**
 * Validates that a recovery date is:
 * 1. Valid YYYY-MM-DD format
 * 2. Within today through 3 days ahead in Asia/Kolkata timezone
 * 3. Not a Sunday
 */
export function validateRecoveryDate(
  dateStr: string,
  now = new Date(),
): { valid: boolean; reason?: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { valid: false, reason: 'Date must be in YYYY-MM-DD format.' };
  }

  const [y, m, d] = dateStr.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() + 1 !== m ||
    check.getUTCDate() !== d
  ) {
    return { valid: false, reason: 'Invalid calendar date.' };
  }

  const todayIst = formatIstDate(now);
  const maxIst = addDaysIst(todayIst, 3);

  if (dateStr < todayIst || dateStr > maxIst) {
    return {
      valid: false,
      reason: `Delivery date must be between ${todayIst} and ${maxIst} (IST).`,
    };
  }

  if (getIstDayOfWeek(dateStr) === 0) {
    return {
      valid: false,
      reason: 'Deliveries are not scheduled on Sundays. Please choose another day.',
    };
  }

  return { valid: true };
}

/**
 * Returns the next valid non-Sunday date starting from tomorrow (or today) in IST.
 */
export function getNextValidRecoveryDate(now = new Date(), offsetDays = 1): string {
  const todayIst = formatIstDate(now);
  for (let i = offsetDays; i <= 3; i++) {
    const candidate = addDaysIst(todayIst, i);
    if (getIstDayOfWeek(candidate) !== 0) {
      return candidate;
    }
  }
  return todayIst;
}
