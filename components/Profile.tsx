"use client";

import { Drawer } from "@base-ui/react/drawer";
import { Heart, SlidersHorizontal, Smile, Sunrise, X } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { dismissInvite, greeting, saveProfile, useProfile } from "@/lib/profile";

// DESIGN PREVIEW (branch feature/profile, not on main): see lib/profile.ts.

const BENEFITS = [
  { icon: Smile, text: "A welcome by name each morning" },
  { icon: Heart, text: "Saved stories and your streak, safe if you change phones" },
  { icon: SlidersHorizontal, text: "Your story types and daily goal follow you" },
];

/**
 * The top of the Saved view: a greeting once there is a profile, otherwise a
 * short invitation to make one (until the reader says "Not now").
 */
export function ProfileHeader() {
  const data = useProfile();
  const [open, setOpen] = useState(false);

  if (data === null) return null;

  if (data.profile) {
    return (
      <p className="hello">
        <Sunrise aria-hidden="true" />
        <span>
          {greeting()}, {data.profile.name}
        </span>
      </p>
    );
  }

  return (
    <>
      {!data.inviteDismissed && (
        <section className="invite" aria-labelledby="invite-title">
          <h2 id="invite-title">Make it yours</h2>
          <p>
            A free profile greets you by name and keeps your saved stories, streak and settings
            safe.
          </p>
          <div className="invite-actions">
            <button type="button" className="btn btn-gold btn-small" onClick={() => setOpen(true)}>
              Create my profile
            </button>
            <button type="button" className="invite-later" onClick={dismissInvite}>
              Not now
            </button>
          </div>
        </section>
      )}
      <ProfileSheet open={open} onOpenChange={setOpen} />
    </>
  );
}

/** The create-profile sheet: what you get, two fields, and the reassurances. */
export function ProfileSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const nameId = useId();
  const emailId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    // Preview only: the real flow emails a six-digit code and waits for it.
    saveProfile({ name, email });
    onOpenChange(false);
  };

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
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
              <Drawer.Title className="profile-title">Make it yours</Drawer.Title>
              <Drawer.Description className="profile-sub">
                Free and optional. It takes about 20 seconds.
              </Drawer.Description>

              <ul className="benefits">
                {BENEFITS.map(({ icon: Icon, text }) => (
                  <li key={text}>
                    <span aria-hidden="true">
                      <Icon />
                    </span>
                    {text}
                  </li>
                ))}
              </ul>

              <form className="profile-form" onSubmit={submit}>
                <label className="field" htmlFor={nameId}>
                  <span>First name</span>
                  <input
                    id={nameId}
                    name="given-name"
                    autoComplete="given-name"
                    autoCapitalize="words"
                    maxLength={40}
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label className="field" htmlFor={emailId}>
                  <span>Email</span>
                  <input
                    id={emailId}
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={120}
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <button type="submit" className="btn btn-gold">
                  Send my sign-in code
                </button>
              </form>

              <p className="reassure">
                No password to remember. No ads and no spam. We never sell or share your details,
                and you can delete your profile any time.
              </p>
              <p className="profile-signin">
                Already have a profile? <button type="button">Sign in</button>
              </p>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
