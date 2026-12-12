"use client";

import { Heart, Sunrise } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { hasSomethingToCarry } from "@/lib/carry";
import { habitDone, openHabit, readDevice } from "@/lib/habit";
import { readPreviewSwitch } from "@/lib/profile";
import { getFlag, setFlag } from "@/lib/progress";
import {
  askToPlayRecap,
  markRecapTold,
  recapUntold,
  recapWaiting,
  useRecapWaiting,
} from "@/lib/recap";
import { settleStreak, useCelebratedDay, useStreak } from "@/lib/streak";
import { askOpenYearGoal, takeCheer, takeNewYearAsk } from "@/lib/year-goal";
import { SavedTab } from "./SavedTab";
import { HabitHost } from "./HabitSheet";
import { ProfileHost } from "./ProfileSheet";
import { FlameIcon } from "./Streak";
import { StreakTab } from "./StreakTab";

export type Tab = "stories" | "saved" | "streak";

interface Tabs {
  tab: Tab;
  setTab: (tab: Tab) => void;
  /** the feed registers how to jump back to its first card (tapping Stories again) */
  setStoriesTop: (fn: (() => void) | null) => void;
}

const TabsContext = createContext<Tabs | null>(null);

/** The tab bar's state, or null outside the app shell. */
export function useTabs(): Tabs | null {
  return useContext(TabsContext);
}

function isTab(v: string | null): v is Tab {
  return v === "stories" || v === "saved" || v === "streak";
}

/**
 * Three tabs along the bottom: Stories (the feed), Saved, and Streak. The feed
 * stays mounted behind the other two, so switching back lands exactly where
 * the reader left off. The tab is mirrored in the address (?tab=saved) so a
 * reload keeps it.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const [tab, setTabState] = useState<Tab>("stories");
  const storiesTop = useRef<(() => void) | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Profiles are a design preview for now: ?profile=preview shows them on this device.
    readPreviewSwitch();
    const t = new URLSearchParams(window.location.search).get("tab");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only readable in the browser
    if (isTab(t) && t !== "stories") setTabState(t);
  }, []);

  const setTab = useCallback((next: Tab) => {
    setTabState(next);
    const url = new URL(window.location.href);
    if (next === "stories") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  }, []);

  // Back after a missed day: a streak freeze covers it, and says so once.
  useEffect(() => {
    const { used, streak } = settleStreak();
    if (used === 0) return;
    toast(used === 1 ? "Streak freeze used" : `${used} streak freezes used`, {
      id: "freeze",
      description: `Your ${streak} day streak is safe.`,
      action: { label: "View", onClick: () => setTab("streak") },
    });
  }, [setTab]);

  // A new week: last week's recap is ready on the Streak tab. Said once.
  useEffect(() => {
    const week = recapWaiting();
    if (!week || !recapUntold(week)) return;
    markRecapTold(week);
    toast("Your week in good news is ready", {
      id: "recap",
      duration: 8000,
      action: {
        label: "Watch",
        onClick: () => {
          askToPlayRecap();
          setTab("streak");
        },
      },
    });
  }, [setTab]);

  // The yearly goal: a quiet cheer at each quarter of it, and around New Year
  // (once, right after a day's reading is done) an invitation to set one.
  const streak = useStreak();
  useEffect(() => {
    if (!streak) return;
    const cheer = takeCheer(streak.today, streak.days);
    if (cheer) {
      const title =
        cheer.quarter === 100
          ? `You reached your ${cheer.year} goal`
          : cheer.quarter === 75
            ? `Three quarters of your ${cheer.year} goal`
            : cheer.quarter === 50
              ? `Halfway to your ${cheer.year} goal`
              : `A quarter of your ${cheer.year} goal`;
      toast(title, {
        id: "year",
        duration: 6000,
        description: `${cheer.done} good-news days${cheer.quarter === 100 ? ". Everything from here is a bonus." : " so far."}`,
      });
    }
    if (!streak.doneToday) return;
    const year = takeNewYearAsk(streak.today);
    if (year) {
      toast(`Set a goal for ${year}?`, {
        id: "year",
        duration: 10_000,
        action: {
          label: "Pick one",
          onClick: () => {
            askOpenYearGoal();
            setTab("streak");
          },
        },
      });
    }
  }, [streak, setTab]);

  // Home screen. Android says when the site has been installed. An iPhone
  // home-screen app starts with empty storage (Safari's does not come along),
  // so its first launch offers to bring the streak over. Said once.
  useEffect(() => {
    const onInstalled = () => {
      habitDone();
      toast("Added to your home screen");
    };
    window.addEventListener("appinstalled", onInstalled);
    const device = readDevice();
    if (device.standalone && device.os === "ios" && !hasSomethingToCarry() && !getFlag("carry-asked")) {
      setFlag("carry-asked");
      toast("Had a streak in Safari?", {
        id: "carry",
        duration: 12_000,
        action: { label: "Bring it over", onClick: openHabit },
      });
    }
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);

  const value = useMemo<Tabs>(
    () => ({
      tab,
      setTab,
      setStoriesTop: (fn) => {
        storiesTop.current = fn;
      },
    }),
    [tab, setTab],
  );

  const choose = (next: Tab) => {
    if (next !== tab) return setTab(next);
    // Tapping the tab you are on goes back to the top, as in other apps.
    if (next === "stories") storiesTop.current?.();
    else pageRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <TabsContext.Provider value={value}>
      <div className="app">
        <div className="app-panels">
          <div
            className="panel panel-stories"
            data-active={tab === "stories" ? "" : undefined}
            inert={tab !== "stories"}
          >
            {children}
          </div>
          {tab !== "stories" && (
            <div ref={pageRef} className="panel panel-page" key={tab}>
              {tab === "saved" ? <SavedTab /> : <StreakTab />}
            </div>
          )}
        </div>
        <TabBar tab={tab} onChoose={choose} />
      </div>
      <HabitHost />
      <ProfileHost />
    </TabsContext.Provider>
  );
}

function TabBar({ tab, onChoose }: { tab: Tab; onChoose: (tab: Tab) => void }) {
  const streak = useStreak();
  const celebratedDay = useCelebratedDay();
  const lit = Boolean(streak?.doneToday);
  // Earned today but not looked at yet: the flame pops and a dot waits on the tab.
  const fresh = lit && celebratedDay !== null && celebratedDay !== streak?.today;
  // Last week's recap is waiting on the Streak tab: the dot shows for that too.
  const recapWaits = useRecapWaiting();

  return (
    <nav className="tabbar" aria-label="Main">
      <button
        type="button"
        className="tab"
        aria-current={tab === "stories" ? "page" : undefined}
        onClick={() => onChoose("stories")}
      >
        <Sunrise aria-hidden="true" />
        <span>Stories</span>
      </button>
      <button
        type="button"
        className="tab tab-saved"
        aria-current={tab === "saved" ? "page" : undefined}
        onClick={() => onChoose("saved")}
      >
        <Heart aria-hidden="true" />
        <span>Saved</span>
      </button>
      <button
        type="button"
        className="tab tab-streak"
        aria-current={tab === "streak" ? "page" : undefined}
        aria-label={
          streak
            ? `Streak: ${streak.current} ${streak.current === 1 ? "day" : "days"}${lit ? ", today done" : ""}`
            : "Streak"
        }
        data-lit={lit ? "" : undefined}
        data-fresh={fresh ? "" : undefined}
        onClick={() => onChoose("streak")}
      >
        <span className="tab-flame" aria-hidden="true">
          <FlameIcon lit={lit} />
          {streak && streak.current > 0 && <span className="tab-count">{streak.current}</span>}
          {(fresh || recapWaits) && <span className="tab-dot" />}
        </span>
        <span aria-hidden="true">Streak</span>
      </button>
    </nav>
  );
}
