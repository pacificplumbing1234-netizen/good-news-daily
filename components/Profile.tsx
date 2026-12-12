"use client";

import { ChevronRight, ShieldCheck, Sunrise, UserRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  deleteProfile,
  greeting,
  openProfile,
  profileLater,
  signOut,
  updateProfile,
  useProfile,
} from "@/lib/profile";

// The places a profile shows up outside its own sheet (components/ProfileSheet.tsx).
// Every one of them renders nothing unless profiles are on for this device
// (lib/profile.ts: live for everyone, or the preview switch).

/**
 * Top of the Saved tab: a welcome by name once signed in; before that, one
 * short invitation (until "Not now", which rests it for two weeks).
 */
export function ProfileHeader({ saved }: { saved: number }) {
  const state = useProfile();
  if (!state.on) return null;

  if (state.profile) {
    return (
      <p className="hello">
        <span className="hello-coin" aria-hidden="true">
          {state.profile.name ? state.profile.name.charAt(0).toUpperCase() : <Sunrise />}
        </span>
        <span>
          {greeting()}
          {state.profile.name ? `, ${state.profile.name}` : ""}
        </span>
      </p>
    );
  }

  if (!state.invite) return null;
  return (
    <section className="invite" aria-labelledby="invite-title">
      <h2 id="invite-title">{saved > 0 ? "Keep these safe" : "Make it yours"}</h2>
      <p>
        A free profile keeps your saved stories, streak and settings safe, on any phone. No password.
      </p>
      <div className="invite-actions">
        <button
          type="button"
          className="btn btn-gold btn-small"
          aria-haspopup="dialog"
          onClick={() => openProfile(saved > 0 ? "saved" : "settings")}
        >
          Create my profile
        </button>
        <button type="button" className="text-link" onClick={profileLater}>
          Not now
        </button>
      </div>
    </section>
  );
}

/** Top of Settings: the way in when signed out; the profile and its controls when signed in. */
export function ProfileSettings() {
  const state = useProfile();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  if (!state.on) return null;

  if (!state.profile) {
    return (
      <button type="button" className="profile-row" aria-haspopup="dialog" onClick={() => openProfile("settings")}>
        <span className="profile-row-icon" aria-hidden="true">
          <UserRound />
        </span>
        <span className="profile-row-text">
          <strong>Create a free profile</strong>
          <span>Keep your streak and saved stories safe. No password.</span>
        </span>
        <ChevronRight aria-hidden="true" />
      </button>
    );
  }

  const p = state.profile;
  return (
    <section className="profile-card" aria-label="Your profile">
      <div className="profile-who">
        <span className="hello-coin" aria-hidden="true">
          {p.name ? p.name.charAt(0).toUpperCase() : <UserRound />}
        </span>
        <div>
          <strong>{p.name || "Your profile"}</strong>
          <span>{p.email}</span>
        </div>
      </div>

      <div className="profile-toggle">
        <div>
          <strong id="morning-email">Morning email</strong>
          <span>The day&rsquo;s stories in your inbox.</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={p.morning}
          aria-labelledby="morning-email"
          className="switch"
          data-on={p.morning ? "" : undefined}
          onClick={() => updateProfile({ morning: !p.morning })}
        >
          <i aria-hidden="true" />
        </button>
      </div>

      {confirming ? (
        <div className="profile-confirm" role="alert">
          <p>Delete your profile for good? What is on this phone stays on this phone.</p>
          <div>
            <button
              type="button"
              className="btn btn-quiet btn-small"
              disabled={deleting}
              onClick={() => {
                setDeleting(true);
                void deleteProfile().then(() => toast("Profile deleted"));
              }}
            >
              {deleting ? "Deleting" : "Delete it"}
            </button>
            <button type="button" className="text-link" onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <div className="profile-ends">
          <button
            type="button"
            className="text-link"
            onClick={() => {
              signOut();
              toast("Signed out", { description: "Your streak and saved stories are still on this phone." });
            }}
          >
            Sign out
          </button>
          <button type="button" className="text-link" onClick={() => setConfirming(true)}>
            Delete my profile
          </button>
        </div>
      )}
    </section>
  );
}

/**
 * Streak tab, under the streak: once there is a streak worth losing, one slim
 * line offering to keep it safe. Gone once signed in.
 */
export function KeepSafeRow({ streak }: { streak: number }) {
  const state = useProfile();
  if (!state.invite || streak < 3) return null;
  return (
    <button type="button" className="year-row" aria-haspopup="dialog" onClick={() => openProfile("streak")}>
      <span className="year-row-icon profile-shield" aria-hidden="true">
        <ShieldCheck />
      </span>
      <span className="year-row-text">
        <strong>Keep your {streak} day streak safe</strong>
        <span>A free profile. No password.</span>
      </span>
      <ChevronRight aria-hidden="true" />
    </button>
  );
}

/** The note at the foot of the Streak tab about where the streak is kept. */
export function StreakKept() {
  const state = useProfile();
  if (state.profile) return <p className="tab-note">Your streak is kept safe with your profile.</p>;
  return (
    <p className="tab-note">
      Your streak lives on this phone. Clearing your browser&rsquo;s data resets it.
      {state.on && (
        <>
          {" "}
          <button type="button" className="profile-link" onClick={() => openProfile("streak")}>
            Keep it safe
          </button>
        </>
      )}
    </p>
  );
}
