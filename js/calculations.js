/**
 * 1RM estimation and IPF GL Points calculation utilities (Classic / Raw).
 */

export const LIFT_LABELS = {
  squat: 'スクワット (SQ)',
  bench: 'ベンチプレス (BP)',
  deadlift: 'デッドリフト (DL)',
};

export const FORMULA_LABELS = {
  oconner: "O'Conner式",
  epley: 'Epley式',
};

/**
 * Default formula per lift:
 * - Bench Press: O'Conner
 * - Squat & Deadlift: Epley
 */
export function getDefaultFormulaForLift(lift) {
  return lift === 'bench' ? 'oconner' : 'epley';
}

/**
 * Calculate estimated 1RM.
 * If effectiveReps === 1, returns weight directly.
 *
 * @param {number} weight - kg
 * @param {number} reps - repetitions (>= 1)
 * @param {'oconner'|'epley'} formula
 * @param {number|null} rpe - optional RPE (5..10). Adds (10 - rpe) effective reps.
 * @returns {number}
 */
export function calculateEstimated1RM(weight, reps, formula, rpe = null) {
  const w = Number(weight);
  const r = Number(reps);
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(r) || r < 1) {
    return 0;
  }

  const rir = rpe !== null && rpe !== '' && Number.isFinite(Number(rpe))
    ? Math.max(0, 10 - Number(rpe))
    : 0;
  const effectiveReps = r + rir;

  if (effectiveReps <= 1) {
    return roundTo(w, 2);
  }

  if (formula === 'oconner') {
    // O'Conner: w * (1 + 0.025 * r)
    return roundTo(w * (1 + effectiveReps / 40), 2);
  }

  // Epley: w * (1 + r / 30)
  return roundTo(w * (1 + effectiveReps / 30), 2);
}

/**
 * Official IPF GL Points coefficients (Classic / Raw, adopted 2020).
 * Bench Press uses official Classic Bench coefficients.
 * Squat and Deadlift use official Classic 3-Lift coefficients as a per-lift reference.
 */
const IPF_GL_COEFFICIENTS = {
  male: {
    three_lift: { a: 1199.72839, b: 1025.18162, c: 0.009210 },
    bench: { a: 320.98041, b: 281.40258, c: 0.010080 },
  },
  female: {
    three_lift: { a: 610.32796, b: 1045.59282, c: 0.030480 },
    bench: { a: 142.40398, b: 442.52671, c: 0.047240 },
  },
};

/**
 * Calculate IPF GL Points (Classic / Raw).
 *
 * @param {number} weightLifted - 1RM (kg)
 * @param {number} bodyweight - kg
 * @param {'male'|'female'} sex
 * @param {'squat'|'bench'|'deadlift'} lift
 * @returns {number}
 */
export function calculateIPFGL(weightLifted, bodyweight, sex, lift) {
  const w = Number(weightLifted);
  const bw = Number(bodyweight);
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(bw) || bw <= 0) {
    return 0;
  }

  const sexKey = sex === 'female' ? 'female' : 'male';
  const eventKey = lift === 'bench' ? 'bench' : 'three_lift';
  const { a, b, c } = IPF_GL_COEFFICIENTS[sexKey][eventKey];

  const denom = a - b * Math.exp(-c * bw);
  if (denom <= 0) return 0;

  return roundTo((w * 100) / denom, 2);
}

export function roundTo(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Build chronological SBD 3-lift total timeline from individual lift logs.
 * Uses the latest known estimated_1rm (and actual_1rm) for each of S/B/D up to each date.
 * Only emits points once all three lifts have at least one estimated_1rm record.
 *
 * @param {Array} logs - sorted chronologically
 * @param {'male'|'female'} sex
 * @param {number} defaultBodyweight
 * @returns {Array}
 */
export function buildTotalTimeline(logs, sex, defaultBodyweight = 70) {
  const sorted = [...logs].sort(
    (a, b) => a.workout_date.localeCompare(b.workout_date) || (a.created_at || '').localeCompare(b.created_at || '')
  );

  const latestEst = { squat: null, bench: null, deadlift: null };
  const latestActual = { squat: null, bench: null, deadlift: null };
  let latestBw = Number(defaultBodyweight) || 70;

  // Group by date so multiple lifts on the same day produce one combined point
  const byDate = new Map();
  for (const log of sorted) {
    if (!byDate.has(log.workout_date)) {
      byDate.set(log.workout_date, []);
    }
    byDate.get(log.workout_date).push(log);
  }

  const timeline = [];
  for (const [date, dayLogs] of byDate.entries()) {
    for (const log of dayLogs) {
      if (log.lift in latestEst) {
        latestEst[log.lift] = Number(log.estimated_1rm);
        if (log.actual_1rm != null) {
          latestActual[log.lift] = Number(log.actual_1rm);
        }
      }
      if (log.bodyweight) {
        latestBw = Number(log.bodyweight);
      }
    }

    if (latestEst.squat != null && latestEst.bench != null && latestEst.deadlift != null) {
      const estTotal = roundTo(latestEst.squat + latestEst.bench + latestEst.deadlift, 2);
      const hasAllActual =
        latestActual.squat != null && latestActual.bench != null && latestActual.deadlift != null;
      const actualTotal = hasAllActual
        ? roundTo(latestActual.squat + latestActual.bench + latestActual.deadlift, 2)
        : null;
      const ipfPoints = calculateIPFGL(estTotal, latestBw, sex, 'total');

      timeline.push({
        workout_date: date,
        squat_est: latestEst.squat,
        bench_est: latestEst.bench,
        deadlift_est: latestEst.deadlift,
        estimated_1rm: estTotal,
        actual_1rm: actualTotal,
        ipf_points: ipfPoints,
        bodyweight: latestBw,
      });
    }
  }

  return timeline;
}
