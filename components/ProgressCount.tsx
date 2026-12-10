export function ProgressCount({
  index,
  total,
  dateLabel,
}: {
  index: number;
  total: number;
  dateLabel: string;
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
      <span aria-hidden="true">{dateLabel}</span>
    </span>
  );
}
