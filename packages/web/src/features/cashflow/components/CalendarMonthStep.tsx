export function CalendarMonthStep({
  label,
  groupLabel,
  prevLabel,
  nextLabel,
  canPrev,
  canNext,
  onStep,
}: {
  label: string;
  groupLabel: string;
  prevLabel: string;
  nextLabel: string;
  canPrev: boolean;
  canNext: boolean;
  onStep: (dir: 1 | -1) => void;
}) {
  return (
    <div className="cf-month-step inline-flex" role="group" aria-label={groupLabel}>
      <button
        type="button"
        className="cf-month-step-btn"
        aria-label={prevLabel}
        disabled={!canPrev}
        onClick={() => onStep(-1)}
      >
        ‹
      </button>
      <span className="cf-month-step-label">{label}</span>
      <button
        type="button"
        className="cf-month-step-btn"
        aria-label={nextLabel}
        disabled={!canNext}
        onClick={() => onStep(1)}
      >
        ›
      </button>
    </div>
  );
}
