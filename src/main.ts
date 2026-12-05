import { mountPanel } from "./panel";

declare global {
  interface Window {
    __justgoBadmintonFill?: boolean;
  }
}

// JustGo's Workbench pages (the site links them as "justgo.com//Workbench.mvc/Show/..."). The panel's button shows
// only while the page lists fixtures: see mountPanel.
if (/Workbench\.mvc\/Show/i.test(location.pathname) && !window.__justgoBadmintonFill) {
  window.__justgoBadmintonFill = true;
  mountPanel();
}
