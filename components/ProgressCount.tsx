import { List } from "lucide-react";

/**
 * "6 / 32  Fri, Dec 11" at the top of a card. With `onOpen` it is a button
 * that opens the list of every story in the feed (components/TodayList.tsx).
 */
export function ProgressCount({
  index,
  total,
  dateLabel,
  onOpen,
}: {
  index: number;
  total: number;
  dateLabel: string;
  onOpen?: () => void;
}) {
  const label = `Story ${index + 1} of ${total}, ${dateLabel}`;
  const inner = (
    <>
      <span aria-hidden="true">
        {index + 1} / {total}
      </span>
      <span aria-hidden="true">{dateLabel}</span>
    </>
  );

  if (!onOpen) {
    return (
      // role="img" makes the label valid on a span and reads the pill as one phrase.
      <span className="count glass" role="img" aria-label={label}>
        {inner}
      </span>
    );
  }
  return (
    <button
      type="button"
      className="count count-btn glass"
      aria-label={`${label}. Show all stories`}
      aria-haspopup="dialog"
      onClick={onOpen}
    >
      <List aria-hidden="true" />
      {inner}
    </button>
  );
}
