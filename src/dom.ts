/** Page structure and small DOM helpers. When JustGo changes its markup, the selectors here need updating. */

export const SEL = {
  fixtureRow: ".fixture-match-row-outer",
  expandBtn: "a.match-control-btn",
  statusBadge: '[id*="-statusName-"]',
  rubber: ".fixture-match-result-capturer",
  rubberTitle: 'input[placeholder="Match Name"]',
  readOnlyTitle: '[id$="-readOnlyMatchName"]', // a finished fixture's rubber title, as text
  readOnlyPlayers: "span.align-self-center", // a finished fixture's two pairs, "Name,Name": home then away
  scoreBtn: 'button[id$="-score"]',
  scoreDetails: '[id$="-scoreDetails"]',
  modal: "#gm-modal.show",
  searchBox: 'input[placeholder^="Search by name"]',
  chip: '[id$="-chips"] .chip', // the popup's selection: one chip per picked player, kept across searches
  chipClose: "i.close", // a chip's x: removes that player from the selection, sends nothing
  doneBtn: "a.btn.btn-info:not(.btn-outline-info)",
  cancelBtn: "a.btn-outline-info",
  okBtn: "a.btn.btn-primary",
  modalClose: ".modal-header button.close",
} as const;

/** Stop: the page is not what was expected. Whatever was saved so far stays saved; nothing else is clicked. */
export class StopError extends Error {}

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Poll until `probe` returns something truthy, or stop with `what` after `timeoutMs`. */
export async function waitFor<T>(
  probe: () => T | null | undefined | false,
  what: string,
  timeoutMs = 15_000,
): Promise<T> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = probe();
    if (value) return value;
    if (Date.now() > end) throw new StopError(`timed out after ${timeoutMs / 1000} s waiting for ${what}`);
    await sleep(100);
  }
}

export const isVisible = (el: Element | null | undefined): el is HTMLElement =>
  el instanceof HTMLElement && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";

/** Rendered text. innerText, not textContent: header parsing needs its line breaks between laid-out blocks. */
export const textOf = (el: Element): string =>
  // biome-ignore lint/performance/useDomNodeTextContent: the rendered line breaks are the point
  el instanceof HTMLElement ? el.innerText : (el.textContent ?? "");

/** Visible elements under `root` matching `selector` whose text is exactly `label` (any case). */
export function buttonsLabelled(root: ParentNode, selector: string, label: string): HTMLElement[] {
  const want = label.toLowerCase();
  return [...root.querySelectorAll(selector)].filter(
    (el): el is HTMLElement => isVisible(el) && (el.textContent ?? "").trim().toLowerCase() === want,
  );
}

/** Fixture rows (date headings are rows too, but have no expand chevron). */
export const fixtureRows = (): HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>(SEL.fixtureRow)].filter((row) => row.querySelector(SEL.expandBtn));

/** Type like a person: the site searches on key events, one request per key. */
export async function typeInto(input: HTMLInputElement, text: string, delayMs = 40): Promise<void> {
  input.focus();
  input.value = "";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  for (const key of text) {
    input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keypress", { key, bubbles: true }));
    input.value += key;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
    await sleep(delayMs);
  }
}

export function setValue(input: HTMLInputElement, value: string): void {
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}
