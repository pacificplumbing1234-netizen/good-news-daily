// Server-safe pieces of the reader preferences (lib/prefs.ts holds the rest,
// which uses React hooks and so cannot be imported by the root layout).

export const PREFS_KEY = "gnd:prefs";

/**
 * Runs in the page head before anything paints: marks the page when the reader
 * has turned some story types off, so the feed can stay hidden for the moment
 * it takes to apply their choice (instead of flashing a story they turned off).
 * It also notes which edition the reader has already started ("gnd:progress",
 * see lib/progress.ts), so the welcome tile can stay hidden for them from the
 * first paint (components/Cover.tsx). And it carries the reader's text size
 * (data-text) so the words never jump from standard to large.
 */
export const PREFS_HEAD_SCRIPT = `try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(PREFS_KEY)})||"null");if(p&&p.hidden&&p.hidden.length)document.documentElement.setAttribute("data-filtered","");if(p&&(p.text===1||p.text===2))document.documentElement.setAttribute("data-text",String(p.text))}catch(e){}try{var g=JSON.parse(localStorage.getItem("gnd:progress")||"null");if(g&&g.date&&g.seenIds&&g.seenIds.length)document.documentElement.setAttribute("data-read",g.date)}catch(e){}`;
