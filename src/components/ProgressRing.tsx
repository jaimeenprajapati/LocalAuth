import { getUrgency } from "../utils/totpUi";

type ProgressRingProps = {
  remaining: number;
  period: number;
  label: string;
};

const RADIUS = 18;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function ProgressRing({ remaining, period, label }: ProgressRingProps) {
  const safePeriod = period > 0 ? period : 30;
  const clamped = Math.max(0, Math.min(remaining, safePeriod));
  const ratio = clamped / safePeriod;
  const dashOffset = CIRCUMFERENCE * (1 - ratio);
  const urgency = getUrgency(clamped, safePeriod);

  return (
    <div
      className={`progress-ring-wrapper progress-ring--${urgency}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safePeriod}
      aria-valuenow={clamped}
      aria-valuetext={`${clamped} seconds remaining`}
    >
      <svg
        className="progress-ring-svg"
        viewBox="0 0 44 44"
        width="44"
        height="44"
        aria-hidden="true"
      >
        <circle
          className="progress-ring-track"
          cx="22"
          cy="22"
          r={RADIUS}
          fill="none"
          strokeWidth="3.5"
        />
        <circle
          className="progress-ring-fill"
          cx="22"
          cy="22"
          r={RADIUS}
          fill="none"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 22 22)"
        />
      </svg>
      <span className="progress-ring-content" aria-hidden="true">
        {clamped}s
      </span>
    </div>
  );
}
