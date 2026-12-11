export function ProgressCount({
  index,
  total,
  dateLabel,
  showDate = true,
}: {
  index: number;
  total: number;
  dateLabel: string;
  showDate?: boolean;
}) {
  return (
    // role="img" makes the label valid on a span and reads the pill as one phrase.
    <span
      className="count glass"
      role="img"
      aria-label={`Story ${index + 1} of ${total}, ${dateLabel}`}
    >
      <span aria-hidden="true">
        {index + 1} / {total}
      </span>
      {showDate && <span aria-hidden="true">{dateLabel}</span>}
    </span>
  );
}
