"use client";

import { Drawer } from "@base-ui/react/drawer";
import { Check, ChevronLeft, Mail, MonitorSmartphone, ShieldCheck, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { readDevice } from "@/lib/habit";
import { localDay } from "@/lib/local";
import {
  OPEN_PROFILE_EVENT,
  cleanEmail,
  emailSuggestion,
  isPreview,
  looksLikeEmail,
  saveProfile,
  service,
  updateProfile,
  type ProfileReason,
} from "@/lib/profile";
import { getSaved } from "@/lib/saved";
import { currentStreak } from "@/lib/streak";

type Step = "why" | "email" | "code" | "name" | "morning" | "done";

const RESEND_AFTER_S = 30;

/**
 * The sign-up sheet, one for the whole site (mounted in AppShell, opened by
 * `openProfile`). The design rules it follows:
 *
 *  - One question per screen. Email, then the code; a first name and the
 *    morning email are asked after the profile exists, and each can be skipped.
 *  - The field sits near the top of a tall sheet, so the keyboard (which covers
 *    the bottom half of a phone) never hides it or its button.
 *  - The phone does the typing where it can: the email field is marked so the
 *    keyboard offers the owner's address, and the code field so the phone
 *    offers the code from the email it just received.
 *  - No password, ever. Signing in again is the same two steps.
 *  - Nothing is asked for before saying what it is for.
 */
export function ProfileHost() {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState<ProfileReason>("settings");

  useEffect(() => {
    const onOpen = (e: Event) => {
      setWhy((e as CustomEvent<ProfileReason>).detail ?? "settings");
      setOpen(true);
    };
    window.addEventListener(OPEN_PROFILE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_PROFILE_EVENT, onOpen);
  }, []);

  return (
    <Drawer.Root open={open} onOpenChange={setOpen}>
      <Drawer.Portal>
        <Drawer.Backdrop className="drawer-backdrop" />
        <Drawer.Viewport className="drawer-viewport">
          <Drawer.Popup className="drawer-popup profile-sheet">
            <div className="drawer-bar">
              <Drawer.Close className="icon-btn drawer-close" aria-label="Close">
                <X aria-hidden="true" />
              </Drawer.Close>
            </div>
            <div className="drawer-handle" aria-hidden="true" />
            <Drawer.Content>
              {/* Mounted when the sheet opens: every opening starts at the first screen. */}
              <Flow why={why} onClose={() => setOpen(false)} />
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function Flow({ why, onClose }: { why: ProfileReason; onClose: () => void }) {
  const [step, setStep] = useState<Step>("why");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  // What this reader has here already, so the promise is about their own things.
  const [have] = useState(() => ({ streak: currentStreak(), saved: getSaved().length }));

  const back = step === "email" ? "why" : step === "code" ? "email" : null;

  return (
    <div className="profile-flow">
      {back && (
        <button type="button" className="profile-back" aria-label="Back" onClick={() => setStep(back)}>
          <ChevronLeft aria-hidden="true" />
        </button>
      )}
      {isPreview() && <p className="profile-preview">Preview: nothing is sent anywhere.</p>}

      {/* Keyed by step, so each screen rises in as the last one leaves. */}
      <div key={step} className="profile-step">
        {step === "why" && <Why why={why} have={have} onNext={() => setStep("email")} />}
        {step === "email" && (
          <EmailStep
            email={email}
            onSent={(address) => {
              setEmail(address);
              setStep("code");
            }}
          />
        )}
        {step === "code" && (
          <CodeStep
            email={email}
            onChange={() => setStep("email")}
            onIn={(known) => {
              saveProfile({ email, name: known?.name ?? "", morning: known?.morning ?? false, since: localDay() });
              // Signing back in: nothing more to ask.
              if (known) {
                setName(known.name);
                setStep("done");
              } else setStep("name");
            }}
          />
        )}
        {step === "name" && (
          <NameStep
            onNext={(given) => {
              setName(given);
              if (given) updateProfile({ name: given });
              setStep("morning");
            }}
          />
        )}
        {step === "morning" && (
          <MorningStep
            email={email}
            onNext={(yes) => {
              updateProfile({ morning: yes });
              setStep("done");
            }}
          />
        )}
        {step === "done" && <Done name={name} have={have} onClose={onClose} />}
      </div>
    </div>
  );
}

const TITLES: Record<ProfileReason, (have: { streak: number; saved: number }) => string> = {
  streak: (have) => (have.streak >= 2 ? `Keep your ${have.streak} day streak safe` : "Keep your streak safe"),
  saved: () => "Keep your saved stories safe",
  picks: () => "Keep your picks for good",
  settings: () => "Make it yours",
};

/** What a profile is for, before anything is asked. */
function Why({
  why,
  have,
  onNext,
}: {
  why: ProfileReason;
  have: { streak: number; saved: number };
  onNext: () => void;
}) {
  // Inside another app's browser (Instagram and the like) everything lives in
  // that app's own storage, so here a profile is the only way it follows them.
  const [inApp] = useState(() => readDevice().inApp);
  return (
    <>
      <Drawer.Title className="profile-title">{TITLES[why](have)}</Drawer.Title>
      <Drawer.Description className="profile-sub">
        A free profile holds on to what you have built here. It takes about 20 seconds.
      </Drawer.Description>

      <ul className="profile-benefits">
        <li>
          <span aria-hidden="true">
            <ShieldCheck />
          </span>
          <div>
            <strong>Your streak, saved stories and settings, safe</strong>
            <p>
              {inApp
                ? `Right now they live only inside ${inApp}. A profile lets them follow you to your own browser.`
                : "Even on a new phone, or if your browser clears its data."}
            </p>
          </div>
        </li>
        <li>
          <span aria-hidden="true">
            <MonitorSmartphone />
          </span>
          <div>
            <strong>The same on every device</strong>
            <p>Phone, tablet and computer stay in step.</p>
          </div>
        </li>
        <li>
          <span aria-hidden="true">
            <Mail />
          </span>
          <div>
            <strong>Good news by email, if you want it</strong>
            <p>One email each morning. Off unless you say yes.</p>
          </div>
        </li>
      </ul>

      <button type="button" className="btn btn-primary profile-go" onClick={onNext}>
        <Mail aria-hidden="true" />
        Continue with email
      </button>
      {/* Reassure without the word "spam": in published tests that word alone cut sign-ups. */}
      <p className="profile-fine">No password. Free. We only email you if you say yes.</p>
    </>
  );
}

function EmailStep({ email, onSent }: { email: string; onSent: (email: string) => void }) {
  const [value, setValue] = useState(email);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const id = useId();
  const tidy = cleanEmail(value);
  const suggestion = emailSuggestion(tidy);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!looksLikeEmail(tidy)) {
      setError(tidy ? "That does not look like a whole email address yet." : "Type your email address to continue.");
      return;
    }
    setError("");
    setBusy(true);
    const result = await service.sendCode(tidy);
    setBusy(false);
    if (result.ok) onSent(tidy);
    else setError(result.why === "offline" ? "No connection. Try again in a moment." : "That did not go through. Try again.");
  };

  return (
    <form onSubmit={(e) => void submit(e)} noValidate>
      <p className="profile-count">Step 1 of 2</p>
      <Drawer.Title className="profile-title">
        <label htmlFor={id}>What&rsquo;s your email?</label>
      </Drawer.Title>
      <Drawer.Description className="profile-sub">
        We&rsquo;ll send a 6-digit code. No password.
      </Drawer.Description>

      {/* Marked up so the phone offers the owner's own address above the keyboard. */}
      <input
        id={id}
        className="profile-input"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="send"
        placeholder="you@example.com"
        maxLength={120}
        autoFocus
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-help`}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          if (error) setError("");
        }}
      />

      <div id={`${id}-help`} className="profile-help" aria-live="polite">
        {error ? (
          <p className="profile-error">{error}</p>
        ) : suggestion ? (
          <button type="button" className="profile-fix" onClick={() => setValue(suggestion)}>
            Did you mean <strong>{suggestion}</strong>?
          </button>
        ) : null}
      </div>

      <button type="submit" className="btn btn-primary profile-go" data-busy={busy ? "" : undefined} aria-busy={busy}>
        {busy ? <span className="profile-spin" aria-hidden="true" /> : null}
        {busy ? "Sending" : "Email me a code"}
      </button>
    </form>
  );
}

function CodeStep({
  email,
  onChange,
  onIn,
}: {
  email: string;
  onChange: () => void;
  onIn: (known: { name: string; morning: boolean } | null) => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(RESEND_AFTER_S);
  const [resent, setResent] = useState(false);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);

  // A new code can be asked for once the first has had time to arrive.
  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  const check = async (digits: string) => {
    setBusy(true);
    setError("");
    const result = await service.checkCode(email, digits);
    setBusy(false);
    if (result.ok) return onIn(result.known);
    setCode("");
    setError(
      result.why === "offline"
        ? "No connection. Try again in a moment."
        : result.why === "expired"
          ? "That code has run out. Send a new one below."
          : "That code did not match. Check the newest email and try again.",
    );
    input.current?.focus();
  };

  const resend = async () => {
    setWait(RESEND_AFTER_S);
    setError("");
    const result = await service.sendCode(email);
    setResent(result.ok);
    if (!result.ok) setError("That did not go through. Try again in a moment.");
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === 6 && !busy) void check(code);
      }}
      noValidate
    >
      <p className="profile-count">Step 2 of 2</p>
      <Drawer.Title className="profile-title">
        <label htmlFor={id}>Check your email</label>
      </Drawer.Title>
      <Drawer.Description className="profile-sub">
        We sent a 6-digit code to <strong>{email}</strong>.{" "}
        <button type="button" className="profile-link" onClick={onChange}>
          Change
        </button>
      </Drawer.Description>

      {/* One field, not six boxes: it is what lets the phone fill the code in
          from the email, and it takes a pasted code in one go (spaces and dashes
          are dropped, so there is no length limit on the field itself). Six
          digits check themselves; the button is there for anyone who expects one. */}
      <input
        ref={input}
        id={id}
        className="profile-input profile-code"
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 ]*"
        enterKeyHint="done"
        placeholder="••••••"
        autoFocus
        disabled={busy}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-help`}
        value={code}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
          setCode(digits);
          if (error) setError("");
          if (digits.length === 6) void check(digits);
        }}
      />

      <div id={`${id}-help`} className="profile-help" aria-live="polite">
        {busy ? (
          <p className="profile-checking">
            <span className="profile-spin" aria-hidden="true" />
            Checking
          </p>
        ) : error ? (
          <p className="profile-error">{error}</p>
        ) : isPreview() ? (
          <p className="profile-note">Preview: no email is sent. Any six digits work (000000 shows a wrong code).</p>
        ) : null}
      </div>

      <button type="submit" className="btn btn-primary profile-go" disabled={code.length !== 6 || busy}>
        Confirm
      </button>

      <p className="profile-resend">
        {wait > 0 ? (
          <>
            {resent ? "Sent again. " : "Nothing yet? "}A new code can be sent in 0:{String(wait).padStart(2, "0")}
          </>
        ) : (
          <button type="button" className="profile-link" onClick={() => void resend()}>
            Send a new code
          </button>
        )}
      </p>
    </form>
  );
}

function NameStep({ onNext }: { onNext: (name: string) => void }) {
  const [value, setValue] = useState("");
  const id = useId();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onNext(value.trim().slice(0, 40));
      }}
    >
      <p className="profile-count profile-in">
        <Check aria-hidden="true" />
        You&rsquo;re in
      </p>
      <Drawer.Title className="profile-title">
        <label htmlFor={id}>What should we call you?</label>
      </Drawer.Title>
      <Drawer.Description className="profile-sub">Just a first name, for your welcome each day.</Drawer.Description>
      <input
        id={id}
        className="profile-input"
        name="given-name"
        type="text"
        autoComplete="given-name"
        autoCapitalize="words"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="next"
        placeholder="First name"
        maxLength={40}
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <div className="profile-pair">
        <button type="submit" className="btn btn-primary">
          Continue
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => onNext("")}>
          Skip
        </button>
      </div>
    </form>
  );
}

/** Asked on its own, after the profile exists: the email is a choice, never a condition. */
function MorningStep({ email, onNext }: { email: string; onNext: (yes: boolean) => void }) {
  return (
    <>
      <span className="profile-coin" aria-hidden="true">
        <Mail />
      </span>
      <Drawer.Title className="profile-title">Want the good news by email?</Drawer.Title>
      <Drawer.Description className="profile-sub">
        One email each morning with the day&rsquo;s stories, sent to {email}. Turn it off in one tap, any time.
      </Drawer.Description>
      <div className="profile-pair">
        <button type="button" className="btn btn-primary" onClick={() => onNext(true)}>
          Yes, send it
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => onNext(false)}>
          Not now
        </button>
      </div>
    </>
  );
}

function Done({
  name,
  have,
  onClose,
}: {
  name: string;
  have: { streak: number; saved: number };
  onClose: () => void;
}) {
  // Say what is now safe in the reader's own terms.
  const kept: string[] = [];
  if (have.streak >= 1) kept.push(`${have.streak} day streak`);
  if (have.saved >= 1) kept.push(`${have.saved} saved ${have.saved === 1 ? "story" : "stories"}`);
  kept.push("settings");
  const list = kept.length === 1 ? kept[0] : `${kept.slice(0, -1).join(", ")} and ${kept[kept.length - 1]}`;

  return (
    <div className="profile-done">
      <span className="profile-coin profile-coin-done" aria-hidden="true">
        <Check />
      </span>
      <Drawer.Title className="profile-title">{name ? `Welcome, ${name}.` : "You’re all set."}</Drawer.Title>
      <Drawer.Description className="profile-sub">
        Your {list} {kept.length === 1 ? "is" : "are"} safe with your profile.
        {isPreview() ? " (In this preview they stay on this phone.)" : ""}
      </Drawer.Description>
      <button type="button" className="btn btn-primary profile-go" onClick={onClose}>
        Done
      </button>
    </div>
  );
}
