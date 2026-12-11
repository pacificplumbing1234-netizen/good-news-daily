"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Flame, Moon, Share, Snowflake, Sparkles, Sun, Sunrise, X, type LucideIcon } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { CATEGORIES } from "@/lib/categories";
import {
  countryName,
  daysLine,
  flagOf,
  recapColors,
  storiesLine,
  summaryStats,
  type Recap,
} from "@/lib/recap";
import { APP_NAME, sharePicture } from "@/lib/share";
import { drawRecapImage } from "@/lib/story-image";
import type { CategoryId } from "@/lib/types";
import { CATEGORY_ICONS, categoryVars } from "./CategoryChip";

type Kind = "intro" | "stories" | "days" | "types" | "persona" | "places" | "number" | "hour" | "summary";

/** Seconds each screen stays up before moving on. The last one waits for the reader. */
const SECONDS: Record<Kind, number> = {
  intro: 3.6,
  stories: 5.4,
  days: 5.8,
  types: 6,
  persona: 5.6,
  places: 5.8,
  number: 5.8,
  hour: 5.4,
  summary: 0,
};

const MAX_FLAGS = 11;

/** Only the screens this week has something to say on. */
function screensFor(recap: Recap): Kind[] {
  const out: Kind[] = ["intro"];
  if (recap.stories > 0) out.push("stories");
  if (recap.daysRead > 0) out.push("days");
  if (recap.types.length >= 2) out.push("types");
  if (recap.persona) out.push("persona");
  if (recap.countries.length >= 2) out.push("places");
  if (recap.bigNumber) out.push("number");
  if (recap.hour) out.push("hour");
  out.push("summary");
  return out;
}

const tone = (id: CategoryId) => ({ accent: CATEGORIES[id].accent, deep: CATEGORIES[id].deep });

/** Each screen has its own color, so moving on feels like turning a page. */
function colorsFor(kind: Kind, recap: Recap): { accent: string; deep: string } {
  switch (kind) {
    case "intro":
      return { accent: "#ffb14d", deep: "#6e2f0a" };
    case "stories":
      return tone("wellbeing");
    case "days":
      return { accent: "#ffc64d", deep: "#7a3a06" };
    case "places":
      return tone("progress");
    case "number":
      return tone("science");
    case "hour": {
      const h = recap.hour?.hour ?? 8;
      if (h >= 5 && h < 12) return tone("energy");
      if (h >= 12 && h < 18) return tone("community");
      if (h >= 18 && h < 22) return tone("kindness");
      return tone("science");
    }
    default:
      return recapColors(recap);
  }
}

function personaIcon(recap: Recap): LucideIcon {
  const id = recap.persona?.id;
  return id && id !== "all" ? CATEGORY_ICONS[id] : Sparkles;
}

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/** A number that counts up from zero when its screen comes on. */
function CountUp({ to, active, still }: { to: number; active: boolean; still: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!active || still) {
      el.textContent = String(to);
      return;
    }
    const wait = 380;
    const length = Math.min(1500, 700 + to * 12);
    const from = performance.now() + wait;
    let frame = 0;
    el.textContent = "0";
    const tick = (now: number) => {
      const p = Math.max(0, Math.min(1, (now - from) / length));
      el.textContent = String(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, active, still]);
  return (
    <>
      <span ref={ref} aria-hidden="true" />
      <span className="sr-only">{to}</span>
    </>
  );
}

// Story-type icons that drift up behind the story count. Fixed values.
const FLOATERS = [
  { x: "6%", s: "2.25rem", t: "9s", wait: "0s" },
  { x: "24%", s: "1.5rem", t: "11s", wait: "1.4s" },
  { x: "44%", s: "2.75rem", t: "10s", wait: "3.1s" },
  { x: "63%", s: "1.75rem", t: "8.5s", wait: "0.7s" },
  { x: "80%", s: "2.5rem", t: "12s", wait: "2.2s" },
  { x: "90%", s: "1.5rem", t: "9.5s", wait: "4.4s" },
  { x: "34%", s: "1.75rem", t: "10.5s", wait: "5.2s" },
  { x: "72%", s: "2rem", t: "11.5s", wait: "6s" },
];

/**
 * "Your week in good news", full screen: a handful of screens that play like
 * a story. Tap the right side to move on and the left to go back, hold to
 * pause, pull down or press the X to leave. The last screen can be shared as
 * a picture.
 */
export function RecapPlayer({
  recap,
  open,
  onOpenChange,
}: {
  recap: Recap | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const nextRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog.Root open={open && recap !== null} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="recap-backdrop" />
        <Dialog.Popup className="recap" initialFocus={nextRef}>
          {recap && <RecapBody recap={recap} nextRef={nextRef} onClose={() => onOpenChange(false)} />}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function RecapBody({
  recap,
  nextRef,
  onClose,
}: {
  recap: Recap;
  nextRef: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const kinds = useMemo(() => screensFor(recap), [recap]);
  const last = kinds.length - 1;
  const [index, setIndex] = useState(0);
  // Bumped on every move so the progress bar restarts even on the same screen.
  const [run, setRun] = useState(0);
  const [paused, setPaused] = useState(false);
  // People who ask for less motion move through it themselves, at their own pace.
  const [still] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  const step = useCallback(
    (by: 1 | -1) => {
      setIndex((i) => Math.max(0, Math.min(last, i + by)));
      setRun((r) => r + 1);
    },
    [last],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  // The share picture is drawn as soon as the recap opens, so the tap on
  // "Share my week" can go straight to the phone's share sheet.
  const stats = useMemo(() => summaryStats(recap), [recap]);
  const tint = useMemo(() => recapColors(recap), [recap]);
  const markRef = useRef<HTMLSpanElement>(null);
  const [picture, setPicture] = useState<File | null>(null);
  useEffect(() => {
    let cancelled = false;
    drawRecapImage({
      range: recap.label,
      title: recap.persona?.name ?? "A week of good news",
      stats,
      accent: tint.accent,
      host: window.location.host,
      appIcon: markRef.current?.querySelector("svg")?.outerHTML,
    })
      .then((blob) => {
        if (!cancelled) setPicture(new File([blob], `my-week-in-good-news-${recap.start}.png`, { type: "image/png" }));
      })
      .catch(() => undefined); // no picture: the share button stays hidden
    return () => {
      cancelled = true;
    };
  }, [recap, stats, tint]);

  // Hold to pause, pull down to leave. A tap is left to the buttons underneath.
  const stage = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number; pulling: boolean; held: boolean; timer: number } | null>(null);
  const swallowTap = useRef(false);

  const settle = () => {
    const el = stage.current;
    if (!el) return;
    el.style.transition = "transform 320ms var(--ease-out)";
    el.style.transform = "";
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("[data-keep]")) return;
    touch.current = {
      x: e.clientX,
      y: e.clientY,
      pulling: false,
      held: false,
      timer: window.setTimeout(() => {
        if (!touch.current) return;
        touch.current.held = true;
        setPaused(true);
      }, 220),
    };
  };

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const t = touch.current;
    const el = stage.current;
    if (!t || !el) return;
    const dy = e.clientY - t.y;
    if (!t.pulling && dy > 12 && dy > Math.abs(e.clientX - t.x)) {
      t.pulling = true;
      window.clearTimeout(t.timer);
      setPaused(true);
    }
    if (!t.pulling) return;
    const pull = Math.max(0, dy);
    el.style.transition = "none";
    el.style.transform = `translateY(${pull}px) scale(${1 - Math.min(pull, 480) / 4800})`;
  };

  const onUp = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const t = touch.current;
    touch.current = null;
    if (!t) return;
    window.clearTimeout(t.timer);
    if (!t.pulling && !t.held) return; // a plain tap
    swallowTap.current = true;
    window.setTimeout(() => (swallowTap.current = false), 80);
    if (t.pulling && !cancelled && e.clientY - t.y > 110) return onClose();
    if (t.pulling) settle();
    setPaused(false);
  };

  const tap = (by: 1 | -1) => {
    if (swallowTap.current) return;
    step(by);
  };

  const Who = personaIcon(recap);
  const topType = recap.types[0];
  const mostOfType = topType?.n ?? 1;
  const figure = recap.bigNumber?.value ?? "";

  const screen = (kind: Kind, active: boolean) => {
    switch (kind) {
      case "intro":
        return (
          <>
            <span className="recap-sun" aria-hidden="true">
              <Sunrise />
            </span>
            <p className="rk rise" style={delay(350)}>
              {recap.partial ? `This week so far, ${recap.label}` : recap.label}
            </p>
            <h2 className="recap-title rise" style={delay(500)}>
              Your week in good news
            </h2>
            <p className="recap-cue" aria-hidden="true">
              Tap to continue
            </p>
          </>
        );
      case "stories":
        return (
          <>
            <div className="recap-floaters" aria-hidden="true">
              {FLOATERS.map((f, i) => {
                const id = recap.types[i % recap.types.length]?.id ?? "energy";
                const Icon = CATEGORY_ICONS[id];
                return (
                  <i
                    key={f.x}
                    style={
                      { "--x": f.x, "--s": f.s, "--t": f.t, "--wait": f.wait, "--c": CATEGORIES[id].accent } as CSSProperties
                    }
                  >
                    <Icon />
                  </i>
                );
              })}
            </div>
            <p className="rk rise" style={delay(150)}>
              {recap.partial ? "So far this week you read" : "This week you read"}
            </p>
            <p className="recap-num pop" style={delay(300)}>
              <CountUp to={recap.stories} active={active} still={still} />
            </p>
            <p className="recap-unit rise" style={delay(700)}>
              good news {recap.stories === 1 ? "story" : "stories"}
            </p>
            <p className="recap-cap rise" style={delay(1900)}>
              {storiesLine(recap)}
            </p>
          </>
        );
      case "days":
        return (
          <>
            <p className="rk rise" style={delay(150)}>
              You showed up
            </p>
            <div className="recap-week" aria-hidden="true">
              {recap.days.map((d, i) => (
                <span
                  key={d.day}
                  className="recap-day"
                  data-read={d.read ? "" : undefined}
                  data-frozen={d.frozen ? "" : undefined}
                  data-future={d.isFuture ? "" : undefined}
                  style={{ "--i": i } as CSSProperties}
                >
                  <b>{d.read ? <Flame /> : d.frozen ? <Snowflake /> : null}</b>
                  {d.letter}
                </span>
              ))}
            </div>
            <p className="recap-big rise" style={delay(1300)}>
              <strong>{recap.daysRead}</strong> {recap.daysRead === 1 ? "day" : "days"}{" "}
              {recap.partial ? "so far" : "out of 7"}
            </p>
            <p className="recap-cap rise" style={delay(1700)}>
              {daysLine(recap)}
            </p>
            {recap.streak >= 2 && (
              <p className="recap-chip rise" style={delay(2100)}>
                <Flame aria-hidden="true" />
                {recap.streak} day streak
              </p>
            )}
          </>
        );
      case "types":
        return (
          <>
            <p className="rk rise" style={delay(150)}>
              What you read most
            </p>
            <ol className="recap-types">
              {recap.types.slice(0, 4).map((t, i) => {
                const Icon = CATEGORY_ICONS[t.id];
                return (
                  <li
                    key={t.id}
                    className="recap-type rise"
                    style={
                      {
                        ...categoryVars(t.id),
                        "--d": `${350 + i * 160}ms`,
                        "--i": i,
                        "--w": Math.max(0.06, t.n / mostOfType),
                      } as CSSProperties
                    }
                  >
                    <span className="recap-type-icon" aria-hidden="true">
                      <Icon />
                    </span>
                    <span className="recap-type-name">{CATEGORIES[t.id].label}</span>
                    <span className="recap-type-n">
                      {t.n}
                      <span className="sr-only"> {t.n === 1 ? "story" : "stories"}</span>
                    </span>
                    <span className="recap-type-bar" aria-hidden="true">
                      <i />
                    </span>
                  </li>
                );
              })}
            </ol>
            {topType && (
              <p className="recap-cap rise" style={delay(1700)}>
                {CATEGORIES[topType.id].label} led the way.
              </p>
            )}
          </>
        );
      case "persona":
        return (
          <>
            <p className="rk rise" style={delay(150)}>
              {recap.partial ? "So far, you are" : "This week you were"}
            </p>
            <div className="recap-badge" aria-hidden="true">
              <span className="recap-rays" />
              <span className="recap-coin">
                <Who />
              </span>
            </div>
            <h3 className="recap-persona rise" style={delay(1000)}>
              {recap.persona?.name}
            </h3>
            <p className="recap-cap rise" style={delay(1500)}>
              {recap.persona?.line}
            </p>
          </>
        );
      case "places":
        return (
          <>
            <p className="rk rise" style={delay(150)}>
              Your good news came from
            </p>
            <p className="recap-num pop" style={delay(300)}>
              <CountUp to={recap.countries.length} active={active} still={still} />
            </p>
            <p className="recap-unit rise" style={delay(700)}>
              countries
            </p>
            <ul className="recap-flags" aria-label={recap.countries.map(countryName).join(", ")}>
              {recap.countries.slice(0, MAX_FLAGS).map((code, i) => (
                <li key={code} style={{ "--i": i } as CSSProperties} aria-hidden="true">
                  {flagOf(code)}
                </li>
              ))}
              {recap.countries.length > MAX_FLAGS && (
                <li className="recap-flags-more" style={{ "--i": MAX_FLAGS } as CSSProperties} aria-hidden="true">
                  +{recap.countries.length - MAX_FLAGS}
                </li>
              )}
            </ul>
            <p className="recap-cap rise" style={delay(2100)}>
              All without leaving your seat.
            </p>
          </>
        );
      case "number":
        return (
          <>
            <p className="rk rise" style={delay(150)}>
              {recap.bigNumber?.big ? "The biggest number in your week" : "A number from your week"}
            </p>
            <p
              className="recap-figure pop"
              data-size={figure.length <= 4 ? "s" : figure.length > 9 ? "l" : undefined}
              style={delay(350)}
            >
              {figure}
            </p>
            <p className="recap-figure-label rise" style={delay(1100)}>
              {recap.bigNumber?.label}
            </p>
          </>
        );
      case "hour": {
        const h = recap.hour?.hour ?? 8;
        const Sky = h >= 5 && h < 9 ? Sunrise : h >= 9 && h < 18 ? Sun : Moon;
        return (
          <>
            <span className="recap-sky" aria-hidden="true">
              <Sky />
            </span>
            <p className="rk rise" style={delay(300)}>
              Your good news hour
            </p>
            <p className="recap-num recap-clock pop" style={delay(450)}>
              {recap.hour?.clock}
              <small>{recap.hour?.ampm}</small>
            </p>
            <h3 className="recap-unit rise" style={delay(1000)}>
              {recap.hour?.name}
            </h3>
            <p className="recap-cap rise" style={delay(1500)}>
              {recap.hour?.line}
            </p>
          </>
        );
      }
      case "summary":
        return (
          <>
            <div className="recap-card rise" style={delay(150)}>
              <p className="rk">My week in good news</p>
              <p className="recap-card-range">{recap.label}</p>
              {recap.persona && (
                <p className="recap-card-who">
                  <span aria-hidden="true">
                    <Who />
                  </span>
                  {recap.persona.name}
                </p>
              )}
              <dl className="recap-stats">
                {stats.map((s) => (
                  <div key={s.label}>
                    <dt>{s.label}</dt>
                    <dd>{s.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="recap-actions rise" style={delay(500)} data-keep>
              {picture && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void sharePicture(picture, `My week in good news on ${APP_NAME}`)}
                >
                  <Share aria-hidden="true" />
                  Share my week
                </button>
              )}
              <button type="button" className="btn btn-quiet" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        );
    }
  };

  return (
    <div
      ref={stage}
      className="recap-stage"
      data-paused={paused ? "" : undefined}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={(e) => onUp(e)}
      onPointerCancel={(e) => onUp(e, true)}
    >
      <Dialog.Title className="sr-only">
        Your week in good news, {recap.label}
      </Dialog.Title>

      <div className="recap-bars" aria-hidden="true">
        {kinds.map((kind, i) => (
          <span
            key={kind}
            className="recap-bar"
            data-state={i < index ? "done" : i === index ? "now" : undefined}
            data-still={still || SECONDS[kind] === 0 ? "" : undefined}
          >
            <i
              key={i === index ? `run-${run}` : "idle"}
              style={{ animationDuration: `${SECONDS[kind]}s` }}
              onAnimationEnd={i === index && i < last ? () => step(1) : undefined}
            />
          </span>
        ))}
      </div>

      <header className="recap-head">
        <span className="recap-brand" ref={markRef}>
          <Sunrise aria-hidden="true" />
          {APP_NAME}
        </span>
        <Dialog.Close className="icon-btn recap-close" aria-label="Close" data-keep>
          <X aria-hidden="true" />
        </Dialog.Close>
      </header>

      <button
        type="button"
        className="recap-zone recap-prev"
        aria-label="Previous"
        disabled={index === 0}
        onClick={() => tap(-1)}
      />
      <button
        ref={nextRef}
        type="button"
        className="recap-zone recap-next"
        aria-label="Next"
        disabled={index === last}
        onClick={() => tap(1)}
      />

      <div aria-live="polite">
        {kinds.map((kind, i) => {
          const active = i === index;
          const colors = colorsFor(kind, recap);
          return (
            <section
              key={kind}
              className="recap-slide"
              data-kind={kind}
              data-active={active ? "" : undefined}
              aria-hidden={!active}
              inert={!active}
              style={{ "--accent": colors.accent, "--deep": colors.deep } as CSSProperties}
            >
              <span className="recap-orb recap-orb-a" aria-hidden="true" />
              <span className="recap-orb recap-orb-b" aria-hidden="true" />
              <div className="recap-content">{screen(kind, active)}</div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
