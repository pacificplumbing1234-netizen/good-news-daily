import type { NextRequest } from "next/server";

/**
 * A calendar file for the morning reminder: one event that repeats every day
 * at the time the reader chose, with an alert and the link. No account and no
 * server memory: the phone's own calendar does the reminding.
 *
 * It has to be a real address (not something made in the page) because that is
 * what iPhone Safari opens as "Add to Calendar". The time has no time zone on
 * purpose, so 7:30 stays 7:30 wherever the reader is.
 *
 * /reminder.ics?t=0730&d=20261212  (time HHMM, first day YYYYMMDD)
 */
export function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const t = searchParams.get("t") ?? "";
  const d = searchParams.get("d") ?? "";
  const time = /^([01]\d|2[0-3])([0-5]\d)$/.exec(t);
  const day = /^(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.exec(d);
  if (!time || !day) return new Response("Bad reminder time", { status: 400 });

  const start = `${d}T${t}00`;
  const endMinutes = Number(time[1]) * 60 + Number(time[2]) + 10;
  const end =
    endMinutes < 24 * 60
      ? `${d}T${String(Math.floor(endMinutes / 60)).padStart(2, "0")}${String(endMinutes % 60).padStart(2, "0")}00`
      : `${d}T235900`;
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Good News Daily//Morning reminder//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:morning-reminder-${t}@good-news-daily`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    "RRULE:FREQ=DAILY",
    "SUMMARY:Good News Daily",
    `DESCRIPTION:Today's good news is ready.\\n${origin}/`,
    `URL:${origin}/`,
    "TRANSP:TRANSPARENT",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Today's good news is ready",
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return new Response(`${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="good-news-daily.ics"',
      "Cache-Control": "no-store",
    },
  });
}
