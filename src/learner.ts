/**
 * "Learn names": reads the players of the season's finished fixtures (Results Confirmed, Awaiting opposition
 * verification, ...) into each team's name pool, so the name boxes can suggest them. Read-only: it clicks only each
 * fixture's expand arrow, to open it and close it again, and the network guard refuses every save while it works.
 */

import { fixtureRows, isVisible, SEL, StopError, sleep, textOf, waitFor } from "./dom";
import { type AuditEntry, type FixtureHeader, pairNames, parseHeader } from "./domain";
import { NetGuard } from "./guard";

export interface Learned {
  readonly header: FixtureHeader;
  readonly home: readonly string[];
  readonly away: readonly string[];
}

const editorOf = (row: HTMLElement): HTMLElement | null =>
  document.getElementById(row.id.replace("-box-", "-match-result-"));

const isOpen = (row: HTMLElement): boolean => {
  const classes = editorOf(row)?.classList;
  return !!classes?.contains("show") && !classes.contains("collapsing");
};

/** Every player name in an open finished fixture, per side; null if its rubbers don't look as expected. */
function readFixture(row: HTMLElement): { home: string[]; away: string[] } | null {
  const home = new Set<string>();
  const away = new Set<string>();
  const rubbers = [...row.querySelectorAll<HTMLElement>(SEL.rubber)];
  for (const rubber of rubbers) {
    if (!rubber.querySelector(SEL.readOnlyTitle)) return null; // editable (Pending): not a finished fixture
    const pairs = [...rubber.querySelectorAll<HTMLElement>(SEL.readOnlyPlayers)].map((s) => pairNames(textOf(s)));
    const [h, a] = pairs;
    if (pairs.length !== 2 || !h || !a) return null;
    for (const n of h) home.add(n);
    for (const n of a) away.add(n);
  }
  return rubbers.length ? { home: [...home], away: [...away] } : null;
}

export async function learnNames(log: (m: string) => void, onAudit: (e: AuditEntry) => void): Promise<Learned[]> {
  const startUrl = location.href;
  const rows = fixtureRows().flatMap((row) => {
    const header = parseHeader(textOf(row));
    return header && header.status !== "Pending" ? [{ row, header }] : [];
  });
  log(`Learning names from ${rows.length} finished fixtures (opening and closing each; nothing is saved)...`);
  const guard = new NetGuard({ onBlock: (m) => log(`BLOCKED ${m}`), onAudit });
  const learned: Learned[] = [];
  try {
    for (const { row, header } of rows) {
      const rules = { fixture: header, saveExpected: false }; // searches and reloads only
      guard.install(() => rules);
      try {
        const unguarded = guard.verify();
        if (unguarded) throw new StopError(`network guard not working, so nothing was opened: ${unguarded}`);
        const wasOpen = isOpen(row);
        const arrow = [...row.querySelectorAll<HTMLElement>(SEL.expandBtn)].find(isVisible);
        if (!wasOpen) {
          if (!arrow) throw new StopError(`${header.home} v ${header.away}: no expand arrow`);
          arrow.click();
          await waitFor(() => isOpen(row) && row.querySelector(SEL.rubber), "the fixture to open", 20_000);
          await sleep(500); // let every rubber render
        }
        if (location.href !== startUrl) throw new StopError(`page changed to ${location.href}`);
        const names = readFixture(row);
        if (!wasOpen && arrow) {
          arrow.click();
          await waitFor(() => !editorOf(row)?.classList.contains("show"), "the fixture to close", 10_000);
        }
        if (guard.blocked.length) throw new StopError("a request was blocked");
        const what = `${header.day.split("-").reverse().join("/")} ${header.home} v ${header.away}`;
        if (!names) {
          log(`${what}: players not readable, skipped`);
          continue;
        }
        learned.push({ header, ...names });
        log(`${what}: ${names.home.length} + ${names.away.length} names`);
      } finally {
        guard.uninstall();
      }
    }
  } finally {
    guard.uninstall();
  }
  return learned;
}
