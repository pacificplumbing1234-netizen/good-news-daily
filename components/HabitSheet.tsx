"use client";

import { Drawer } from "@base-ui/react/drawer";
import {
  BellRing,
  CalendarPlus,
  Check,
  ClipboardPaste,
  Copy,
  Ellipsis,
  EllipsisVertical,
  Share,
  SquarePlus,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { hasSomethingToCarry, looksPacked, packState, unpackState } from "@/lib/carry";
import {
  DEFAULT_REMINDER,
  OPEN_HABIT_EVENT,
  askToInstall,
  calendarFileHref,
  clockLabel,
  getHabit,
  googleCalendarHref,
  habitDone,
  readDevice,
  useCanInstall,
  type Device,
} from "@/lib/habit";
import { copyLink } from "@/lib/share";

/**
 * "Make it a morning habit", one sheet for the whole site: it opens from the
 * end screen's offer, from Settings, and on the first launch from an iPhone
 * home screen. Mounted once (components/AppShell.tsx) and opened by an event.
 */
export function HabitHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_HABIT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_HABIT_EVENT, onOpen);
  }, []);

  return (
    <Drawer.Root open={open} onOpenChange={setOpen}>
      <Drawer.Portal>
        <Drawer.Backdrop className="drawer-backdrop" />
        <Drawer.Viewport className="drawer-viewport">
          <Drawer.Popup className="drawer-popup settings">
            <div className="drawer-bar">
              <Drawer.Close className="icon-btn drawer-close" aria-label="Close">
                <X aria-hidden="true" />
              </Drawer.Close>
            </div>
            <div className="drawer-handle" aria-hidden="true" />
            <Drawer.Content>
              {/* Mounted when the sheet opens, so it reads the phone as it is right now. */}
              <HabitBody />
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function HabitBody() {
  const [device] = useState<Device>(() => readDevice());

  return (
    <>
      <Drawer.Title className="settings-title">Make it a morning habit</Drawer.Title>
      <Drawer.Description className="setup-lede">
        Two small things that make it easy to come back.
      </Drawer.Description>

      <section className="habit-card" aria-labelledby="habit-home">
        <h3 id="habit-home">
          <SquarePlus aria-hidden="true" />
          On your home screen
        </h3>
        <HomeScreen device={device} />
      </section>

      {/* Calendar links do not work inside another app's browser, so the reminder waits. */}
      {!device.inApp && (
        <section className="habit-card" aria-labelledby="habit-remind">
          <h3 id="habit-remind">
            <BellRing aria-hidden="true" />
            A morning reminder
          </h3>
          <Reminder device={device} />
        </section>
      )}
    </>
  );
}

/** The right way onto the home screen for this phone and this browser. */
function HomeScreen({ device }: { device: Device }) {
  const canInstall = useCanInstall();
  const [carry] = useState(() => hasSomethingToCarry());
  const [copied, setCopied] = useState(false);

  if (device.standalone) {
    return (
      <>
        <p className="habit-ok">
          <Check aria-hidden="true" />
          Done. Good News opens from your home screen.
        </p>
        {device.os === "ios" && <BringStreak />}
      </>
    );
  }

  if (device.inApp) {
    return (
      <>
        <p className="habit-text">
          You are inside {device.inApp}, which cannot add sites to your home screen. Open this page in{" "}
          {device.os === "ios" ? "Safari" : "your browser"} first:
        </p>
        <ol className="habit-steps">
          <li>
            Tap the <Ellipsis aria-label="three dots" /> menu on this screen.
          </li>
          <li>Choose &ldquo;Open in browser&rdquo;.</li>
        </ol>
        <button type="button" className="btn btn-quiet btn-small" onClick={() => void copyLink("/")}>
          <Copy aria-hidden="true" />
          Copy the link instead
        </button>
      </>
    );
  }

  if (canInstall) {
    return (
      <>
        <p className="habit-text">One tap each morning, no searching for the link.</p>
        <button
          type="button"
          className="btn btn-primary btn-small"
          onClick={() =>
            void askToInstall().then((yes) => {
              if (yes) habitDone();
            })
          }
        >
          <SquarePlus aria-hidden="true" />
          Add to Home Screen
        </button>
      </>
    );
  }

  if (device.os === "ios") {
    const copyStreak = async () => {
      try {
        await navigator.clipboard.writeText(packState());
        setCopied(true);
      } catch {
        toast("Could not copy your streak");
      }
    };
    return (
      <>
        <p className="habit-text">One tap each morning, no searching for the link.</p>
        <ol className="habit-steps">
          {carry && (
            <li>
              Take your streak and saved stories with you.
              <button
                type="button"
                className="btn btn-quiet btn-small"
                data-done={copied ? "" : undefined}
                onClick={() => void copyStreak()}
              >
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {copied ? "Copied" : "Copy my streak"}
              </button>
            </li>
          )}
          <li>
            Tap <Share aria-label="the Share button" /> in {device.iosSafari ? "Safari" : "your browser"}. If you
            do not see it, tap <Ellipsis aria-label="the three dots" /> first.
          </li>
          <li>
            Choose <SquarePlus aria-hidden="true" /> &ldquo;Add to Home Screen&rdquo;, then &ldquo;Add&rdquo;.
          </li>
          {carry && <li>Open Good News from your home screen and tap &ldquo;Bring my streak&rdquo;.</li>}
        </ol>
      </>
    );
  }

  if (device.os === "android") {
    return (
      <>
        <p className="habit-text">One tap each morning, no searching for the link.</p>
        <ol className="habit-steps">
          <li>
            Tap <EllipsisVertical aria-label="the three dots" /> at the top of your browser.
          </li>
          <li>Choose &ldquo;Add to Home screen&rdquo;.</li>
        </ol>
      </>
    );
  }

  return (
    <>
      <p className="habit-text">Good News is made for your phone. Open this address there and add it to the home screen.</p>
      <button type="button" className="btn btn-quiet btn-small" onClick={() => void copyLink("/")}>
        <Copy aria-hidden="true" />
        Copy the link
      </button>
    </>
  );
}

/**
 * In the home-screen app on iPhone: read back what "Copy my streak" put on the
 * clipboard in Safari. A field is offered when the phone will not hand the
 * clipboard over.
 */
function BringStreak() {
  const [manual, setManual] = useState(false);
  const [text, setText] = useState("");

  const bring = (packed: string) => {
    if (!looksPacked(packed) || !unpackState(packed)) return false;
    toast("Your streak is here", { description: "Saved stories and settings came too." });
    // Everything on the page was read before the data arrived: start it again.
    window.setTimeout(() => window.location.reload(), 900);
    return true;
  };

  const paste = async () => {
    try {
      if (bring(await navigator.clipboard.readText())) return;
    } catch {
      // not allowed to read the clipboard: fall through to the field
    }
    setManual(true);
  };

  return (
    <div className="habit-bring">
      <p className="habit-text">
        Had a streak in Safari? Copy it there (Saved, Settings, Home screen), then bring it in here.
      </p>
      <button type="button" className="btn btn-quiet btn-small" onClick={() => void paste()}>
        <ClipboardPaste aria-hidden="true" />
        Bring my streak
      </button>
      {manual && (
        <div className="habit-paste">
          <label htmlFor="habit-paste">Nothing to bring in yet. Paste it here if you copied it:</label>
          <input
            id="habit-paste"
            type="text"
            value={text}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Paste"
            onChange={(e) => {
              setText(e.target.value);
              bring(e.target.value);
            }}
          />
        </div>
      )}
    </div>
  );
}

/** A repeating event in the phone's own calendar. Nothing is kept by the site. */
function Reminder({ device }: { device: Device }) {
  const [time, setTime] = useState(() => getHabit().time || DEFAULT_REMINDER);
  // iPhone Safari (and the home-screen app) opens a calendar file as "Add to
  // Calendar". Everywhere else Google Calendar's own page is the surer path.
  const fileFirst = device.os === "ios" && (device.iosSafari || device.standalone);

  const file = (
    <a className={fileFirst ? "btn btn-primary btn-small" : "text-link"} href={calendarFileHref(time)} onClick={() => habitDone(time)}>
      {fileFirst && <CalendarPlus aria-hidden="true" />}
      {fileFirst ? "Add to Calendar" : "Use another calendar"}
    </a>
  );
  const google = (
    <a
      className={fileFirst ? "text-link" : "btn btn-primary btn-small"}
      href={googleCalendarHref(time)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => habitDone(time)}
    >
      {!fileFirst && <CalendarPlus aria-hidden="true" />}
      {fileFirst ? "Use Google Calendar" : "Add to Google Calendar"}
    </a>
  );

  return (
    <>
      <p className="habit-text">Your own calendar nudges you each day. No account, nothing sent to us.</p>
      <label className="habit-time">
        <span>Remind me at</span>
        <input
          type="time"
          value={time}
          step={300}
          onChange={(e) => {
            if (/^\d{2}:\d{2}$/.test(e.target.value)) setTime(e.target.value);
          }}
        />
      </label>
      <div className="habit-actions">
        {fileFirst ? file : google}
        {fileFirst ? google : file}
      </div>
      <p className="habit-note">
        Repeats every day at {clockLabel(time)}. Remove it in your calendar whenever you like.
      </p>
    </>
  );
}
