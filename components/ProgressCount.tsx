import { List } from "lucide-react";

/**
 * "6 / 32" at the top of a card. With `onOpen` it is a button that opens the
 * list of every story in the feed (components/TodayList.tsx). The date is
 * shown only when it tells the reader something: an earlier edition, or a
 * "Want more" story from another day. On today's stories it was noise.
 */
export function ProgressCount({
  index,
  total,
  dateLabel,
  onOpen,
}: {
  index: number;
  total: number;
  dateLabel?: string;
  onOpen?: () => void;
}) {
  const label = `Story ${index + 1} of ${total}${dateLabel ? `, ${dateLabel}` : ""}`;
  const inner = (
    <>
      <span aria-hidden="true">
        {index + 1} / {total}
      </span>
      {dateLabel && <span aria-hidden="true">{dateLabel}</span>}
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
