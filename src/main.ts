import { mountPanel } from "./panel";

declare global {
  interface Window {
    __justgoBadmintonFill?: boolean;
  }
}

// Only on the division's Fixtures and Results page (the site links it as "justgo.com//Workbench.mvc/Show/...").
if (/Workbench\.mvc\/Show/i.test(location.pathname) && !window.__justgoBadmintonFill) {
  window.__justgoBadmintonFill = true;
  mountPanel();
}
