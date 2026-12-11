// Server-safe pieces of the reader preferences (lib/prefs.ts holds the rest,
// which uses React hooks and so cannot be imported by the root layout).

export const PREFS_KEY = "gnd:prefs";

/**
 * Runs in the page head before anything paints: marks the page when the reader
 * has turned some story types off, so the feed can stay hidden for the moment
 * it takes to apply their choice (instead of flashing a story they turned off).
 */
export const PREFS_HEAD_SCRIPT = `try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(PREFS_KEY)})||"null");if(p&&p.hidden&&p.hidden.length)document.documentElement.setAttribute("data-filtered","")}catch(e){}`;
