export interface QuotaWindow {
  used: number;
  limit: number;
  resetsAt: Date;
}

export interface QuotaCheck {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  resetsAt: Date;
  reason?: string;
}

export const UTC_DAY_MS = 24 * 60 * 60 * 1000;

export function dayStartUtc(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function nextDayStartUtc(now: Date = new Date()): Date {
  return new Date(dayStartUtc(now).getTime() + UTC_DAY_MS);
}

export function effectiveDailyCap(perUserCap: number | null, defaultCap: number): number {
  return perUserCap != null && perUserCap > 0 ? perUserCap : defaultCap;
}

export function checkSendQuota(
  usedToday: number,
  recipients: number,
  opts: { perUserCap: number | null; defaultCap: number; now?: Date },
): QuotaCheck {
  const { perUserCap, defaultCap } = opts;
  const now = opts.now ?? new Date();
  const limit = effectiveDailyCap(perUserCap, defaultCap);
  const resetsAt = nextDayStartUtc(now);
  const wouldUse = usedToday + recipients;
  if (wouldUse > limit) {
    return {
      allowed: false,
      used: usedToday,
      limit,
      remaining: Math.max(0, limit - usedToday),
      resetsAt,
      reason: `Daily send cap reached: ${usedToday} of ${limit} used (${recipients} more recipient(s) would exceed it). Resets ${resetsAt.toISOString()}.`,
    };
  }
  return {
    allowed: true,
    used: usedToday,
    limit,
    remaining: limit - wouldUse,
    resetsAt,
  };
}