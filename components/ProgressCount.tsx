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
    <span className="count glass" aria-label={`Story ${index + 1} of ${total}, ${dateLabel}`}>
      <span aria-hidden="true">
        {index + 1} / {total}
      </span>
      <span aria-hidden="true">{dateLabel}</span>
    </span>
  );
}
