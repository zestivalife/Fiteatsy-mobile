type RecoveryTrendScore = {
  healthDay: string | null | undefined;
  scoreValue: number | null;
};

const healthDayPattern = /^\d{4}-\d{2}-\d{2}$/;

const localHealthDayFor = (timestampISO: string, timezone: string): string | null => {
  const timestamp = Date.parse(timestampISO);
  if (!Number.isFinite(timestamp)) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date(timestamp));
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const healthDay = `${values.year}-${values.month}-${values.day}`;
    return healthDayPattern.test(healthDay) ? healthDay : null;
  } catch {
    return null;
  }
};

/** Converts the authenticated account's existing creation timestamp to its health day. */
export const registrationHealthDayFor = (createdAtISO: string | null | undefined, timezone: string) =>
  createdAtISO ? localHealthDayFor(createdAtISO, timezone) : null;

export const isRecoveryTrendEligible = (
  healthDay: string | null | undefined,
  registrationHealthDay: string | null
) => Boolean(registrationHealthDay && healthDay && healthDayPattern.test(healthDay) && healthDay >= registrationHealthDay);

/**
 * A display projection only. It deliberately leaves the supplied raw records
 * intact so historical observations and score history retain their existing
 * consumers. A missing account-registration authority fails closed.
 */
export const projectRecoveryTrendScores = <T extends RecoveryTrendScore>(
  scores: readonly T[],
  registrationHealthDay: string | null
) => scores.map((score) => ({
  ...score,
  scoreValue: isRecoveryTrendEligible(score.healthDay, registrationHealthDay) ? score.scoreValue : null
}));

export const projectRecoveryTrendDays = <T extends {
  healthDay: string;
  recovery: { score: number | null; status: string; calculatedAt: string; methodologyVersion: string };
}>(days: readonly T[], registrationHealthDay: string | null) => days.map((day) => ({
  healthDay: day.healthDay,
  score: isRecoveryTrendEligible(day.healthDay, registrationHealthDay) ? day.recovery.score : null,
  status: day.recovery.status,
  calculatedAt: day.recovery.calculatedAt,
  calculationVersion: day.recovery.methodologyVersion,
  eligibleForRecoveryTrend: isRecoveryTrendEligible(day.healthDay, registrationHealthDay)
}));
