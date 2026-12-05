/**
 * Fills one fixture's players and scores. Clicks only, inside the chosen fixture: its expand chevron, the
 * player-lookup and SCORES buttons, and in the popup the search box, row checkboxes, DONE / CANCEL / OK / x.
 * Never Submit. A field already holding the wanted value is skipped; one holding something else stops the run,
 * unless the user chose to overwrite (to correct a mistake), when it is replaced.
 *
 * This is the imperative shell: it finds, clicks and waits. Every decision (does the header still match, which
 * member does a name mean, what to do with a field) is a pure function in domain.ts.
 */

import { buttonsLabelled, isVisible, SEL, StopError, setValue, sleep, textOf, typeInto, waitFor } from "./dom";
import {
  type AuditEntry,
  assertNever,
  classifySearch,
  describe,
  type FillInput,
  type FixtureKey,
  type Format,
  formatGames,
  formatOf,
  type Game,
  gamesIn,
  type Member,
  norm,
  type Pair,
  type Pairing,
  parseHeader,
  parsePairing,
  planNames,
  planScores,
  playersFor,
  type RubberScore,
  type Side,
  sameFixture,
} from "./domain";
import { NetGuard } from "./guard";

export type Log = (message: string) => void;

export interface FillOptions {
  readonly dryRun: boolean; // check names on JustGo, save nothing
  readonly overwrite: boolean; // replace fields that differ instead of stopping
}

export class Filler {
  private readonly guard: NetGuard;
  private readonly startUrl = location.href;
  private readonly fmt: Format;
  private readonly dryRun: boolean;
  private readonly overwrite: boolean;
  private saveExpected = false; // true only while waiting on our own DONE/OK
  /** Names JustGo confirmed this run, per side: a unique exact search match, or already in a rubber's field. */
  readonly confirmed = { home: new Set<string>(), away: new Set<string>() };

  constructor(
    private readonly rowId: string,
    private readonly fixture: FixtureKey,
    private readonly input: FillInput,
    options: FillOptions,
    private readonly log: Log,
    onAudit: (entry: AuditEntry) => void,
  ) {
    this.fmt = formatOf(input.discipline);
    this.dryRun = options.dryRun;
    this.overwrite = options.overwrite;
    this.guard = new NetGuard({ onBlock: (message) => log(`BLOCKED ${message}`), onAudit });
  }

  async run(): Promise<void> {
    const confirm = window.confirm;
    const alert = window.alert;
    try {
      await this.open();
      this.guard.install(() => ({ fixture: this.fixture, saveExpected: this.saveExpected }));
      const unguarded = this.guard.verify();
      if (unguarded) throw new StopError(`network guard not working, so nothing was saved: ${unguarded}`);
      window.confirm = () => false; // any "are you sure?" the site asks is answered No
      window.alert = () => {};
      for (let n = 1; n <= this.fmt.rubbers; n++) {
        const [, pairing] = this.rubber(n);
        for (const side of ["home", "away"] as const) {
          const wanted = playersFor(this.input[side], pairing[side]);
          if (!wanted)
            throw new StopError(`rubber ${n} ${side}: the title names ${pairing[side].join("+")}, not in your lineup`);
          this.log(`rubber ${n} ${side}: ${await this.fillPlayers(n, side, wanted)}`);
        }
      }
      for (const [i, score] of (this.input.scores ?? []).entries()) {
        this.log(`rubber ${i + 1} scores: ${await this.fillScores(i + 1, score)}`);
      }
      this.log(`Header now: ${textOf(this.row()).split("\n").filter(Boolean).slice(0, 6).join(" | ")}`);
      this.log(
        this.dryRun ? "Dry run done: nothing was saved." : "Done. Nothing was submitted: review, then Submit yourself.",
      );
    } catch (e) {
      try {
        await this.closeModal(); // guard still on: closing cannot save anything
      } catch {
        this.log("A popup is still open: close it WITHOUT saving (CANCEL or x).");
      }
      throw e;
    } finally {
      this.guard.uninstall(); // so your own Submit is not blocked
      window.confirm = confirm;
      window.alert = alert;
    }
  }

  // -- fixture

  private row(): HTMLElement {
    const row = document.getElementById(this.rowId);
    if (!row) throw new StopError("the fixture row disappeared from the page");
    return row;
  }

  /** Before every click: same page, same fixture header, nothing blocked. */
  private check(): void {
    if (location.href !== this.startUrl) throw new StopError(`page changed to ${location.href}`);
    if (!sameFixture(parseHeader(textOf(this.row())), this.fixture))
      throw new StopError("fixture header no longer matches");
    if (this.guard.blocked.length) throw new StopError("a server command was blocked");
  }

  private click(el: Element | null | undefined, what: string): void {
    this.check();
    if (!isVisible(el)) throw new StopError(`${what} not found or not visible`);
    el.click();
  }

  private clickOnly(candidates: Element[], what: string): void {
    if (candidates.length !== 1) throw new StopError(`expected exactly one ${what}, found ${candidates.length}`);
    this.click(candidates[0], what);
  }

  private async open(): Promise<void> {
    const status = this.row().querySelector(SEL.statusBadge)?.textContent?.trim() ?? "";
    if (status !== "Pending") throw new StopError(`fixture status is "${status}", not Pending; refusing to edit`);
    const editor = document.getElementById(this.rowId.replace("-box-", "-match-result-"));
    if (!editor?.classList.contains("show")) {
      this.log(`Expanding ${describe(this.fixture)}`);
      this.clickOnly([...this.row().querySelectorAll(SEL.expandBtn)].filter(isVisible), "expand chevron");
    }
    const want = this.fmt.rubbers;
    await waitFor(() => this.rubbers().length >= want, "the rubbers to load", 30_000);
    if (this.rubbers().length !== want)
      throw new StopError(
        `expected ${want} rubbers for ${this.input.discipline}, found ${this.rubbers().length}: is the discipline right?`,
      );
  }

  private rubbers(): HTMLElement[] {
    return [...this.row().querySelectorAll<HTMLElement>(SEL.rubber)];
  }

  /** Rubber n's editor and which pairs meet in it, after checking the fixture header still matches. */
  private rubber(n: number): [HTMLElement, Pairing] {
    this.check();
    const cap = this.rubbers()[n - 1];
    if (!cap) throw new StopError(`rubber ${n} not found`);
    const title = cap.querySelector<HTMLInputElement>(SEL.rubberTitle)?.value ?? "";
    const pairing = parsePairing(title);
    if (!pairing) throw new StopError(`rubber ${n}: unexpected title "${title}"`);
    return [cap, pairing];
  }

  private playerField(cap: HTMLElement, side: Side): HTMLTextAreaElement | undefined {
    return cap.querySelectorAll<HTMLTextAreaElement>("textarea")[side === "home" ? 0 : 1];
  }

  // -- popups

  private modal(): Promise<HTMLElement> {
    return waitFor(() => document.querySelector<HTMLElement>(SEL.modal), "the popup to open");
  }

  private async modalClosed(): Promise<void> {
    await waitFor(() => !document.querySelector(SEL.modal), "the popup to close");
    await sleep(300);
  }

  /** Click DONE/OK and wait for the site's save-then-reload round trip. */
  private async saveVia(button: HTMLElement[], what: string): Promise<void> {
    const before = this.guard.reloads;
    this.saveExpected = true; // the guard lets this click's save through, and no other
    try {
      this.clickOnly(button, what);
      await waitFor(
        () => this.guard.reloads > before || this.guard.blocked.length > 0,
        `JustGo to confirm ${what}`,
        30_000,
      );
    } finally {
      this.saveExpected = false;
    }
    this.check();
    await this.modalClosed();
    this.check();
  }

  /** Close an open popup without saving: CANCEL in the player popup, the header x in the scores popup. */
  private async closeModal(): Promise<void> {
    const modal = document.querySelector<HTMLElement>(SEL.modal);
    if (!modal) return;
    const button =
      buttonsLabelled(modal, SEL.cancelBtn, "cancel")[0] ??
      [...modal.querySelectorAll<HTMLElement>(SEL.modalClose)].find(isVisible);
    if (!button) throw new StopError("open popup has no CANCEL or close button");
    button.click();
    await this.modalClosed();
  }

  // -- players

  private async fillPlayers(n: number, side: Side, wanted: Pair): Promise<string> {
    const [cap] = this.rubber(n);
    const area = this.playerField(cap, side);
    if (!area) throw new StopError(`rubber ${n}: ${side} player field not found`);
    const plan = planNames(area.value, wanted, this.overwrite);
    let replacing = "";
    switch (plan.kind) {
      case "done":
        for (const name of wanted) this.confirmed[side].add(name);
        return "already set";
      case "conflict":
        throw new StopError(
          `rubber ${n} ${side}: field holds "${plan.found}", not ${wanted.join(", ")} (tick Overwrite to replace it)`,
        );
      case "fill":
        break;
      case "replace":
        replacing = ` (replacing ${plan.found})`;
        break;
      default:
        assertNever(plan);
    }

    const base = area.id.replace(/-input$/, "");
    this.click(cap.querySelector(`#${CSS.escape(`MDBField-${base}-fireLookup`)}`), "player lookup button");
    const modal = await this.modal();
    if (!textOf(modal).startsWith("Select Players")) throw new StopError("player popup has an unexpected title");
    await sleep(800);
    if (replacing) await this.removeChips(modal);
    else if (this.chips(modal).length)
      throw new StopError(
        `rubber ${n} ${side}: the field is empty but the popup holds ${this.chips(modal).join(", ")}`,
      );
    const picked: string[] = [];
    for (const name of wanted) {
      picked.push(await this.pick(modal, name));
      this.confirmed[side].add(name);
    }
    const chips = this.chips(modal);
    if (planNames(chips.join(", "), wanted, false).kind !== "done")
      // the popup accepts any number of players
      throw new StopError(`rubber ${n} ${side}: the popup holds ${chips.join(", ")}, not exactly ${wanted.join(", ")}`);
    if (this.dryRun) {
      await this.closeModal();
      return `dry run ok: ${picked.join(", ")}${replacing}`;
    }
    await this.saveVia(buttonsLabelled(modal, SEL.doneBtn, "done"), "DONE");
    const now = this.playerField(this.rubber(n)[0], side)?.value ?? "";
    if (planNames(now, wanted, false).kind !== "done")
      // exactly these two, no leftovers
      throw new StopError(`rubber ${n} ${side}: after DONE the field shows "${now}"`);
    return picked.join(", ") + replacing;
  }

  /** The players the popup has selected, as its chips show them. */
  private chips(modal: HTMLElement): string[] {
    return [...modal.querySelectorAll<HTMLElement>(SEL.chip)].map((c) => textOf(c).split(/\s+/).join(" ").trim());
  }

  /** Clear the popup's selection (the field's current players) before picking replacements. */
  private async removeChips(modal: HTMLElement): Promise<void> {
    for (let i = 0; i < 10; i++) {
      const chip = modal.querySelector<HTMLElement>(SEL.chip);
      if (!chip) return;
      this.click(chip.querySelector(SEL.chipClose), `x on ${textOf(chip).trim()}`);
      await sleep(300);
    }
    throw new StopError(`could not clear the popup's players: ${this.chips(modal).join(", ")}`);
  }

  /** The one member `name` means, from the answers to its search. */
  private lookup(name: string): Member {
    const found = classifySearch(name, this.guard.searches.get(name) ?? []);
    switch (found.kind) {
      case "one":
        return found.member;
      case "none":
        throw new StopError(
          `"${name}": no member with that exact name on JustGo; similar: ${found.similar.join(", ")}`,
        );
      case "several":
        throw new StopError(`"${name}": ${found.members.length} members with that exact name on JustGo; pick by hand`);
      default:
        return assertNever(found);
    }
  }

  private async pick(modal: HTMLElement, name: string): Promise<string> {
    const box = modal.querySelector<HTMLInputElement>(SEL.searchBox);
    if (!box) throw new StopError("search box not found in player popup");
    this.check();
    this.guard.searches.delete(name);
    await typeInto(box, name);
    await waitFor(() => this.guard.searches.has(name), `search results for "${name}"`, 10_000);
    await sleep(800); // the page often sends the same search twice; let the table settle
    const member = this.lookup(name);
    if (this.chips(modal).some((c) => norm(c) === norm(name))) return `${name} #${member.id}`; // already selected

    for (const tr of modal.querySelectorAll("tbody tr")) {
      const cells = [...tr.querySelectorAll("td")].map((td) => norm(textOf(td)));
      if (!cells.includes(norm(name))) continue;
      const checkbox = tr.querySelector<HTMLInputElement>("input[type=checkbox]");
      if (!checkbox) break;
      if (checkbox.checked) return `${name} #${member.id}`; // already picked: a click would untick it
      this.click(modal.querySelector(`label[for="${CSS.escape(checkbox.id)}"]`), `checkbox for ${name}`);
      await sleep(300);
      if (!checkbox.checked) throw new StopError(`could not tick ${name}`);
      return `${name} #${member.id}`;
    }
    throw new StopError(`"${name}" found on the server but not in the popup table`);
  }

  // -- scores

  /** Games the rubber shows: from the score details element when it holds them, else the rubber's text. */
  private shownScores(n: number, cap: HTMLElement): Game[] {
    for (const where of [cap.querySelector(SEL.scoreDetails), cap]) {
      if (!where) continue;
      const games = gamesIn(textOf(where));
      if (games === null) throw new StopError(`rubber ${n}: cannot tell the scores apart from other text`);
      if (games.length) return games;
    }
    return [];
  }

  private async fillScores(n: number, wanted: RubberScore): Promise<string> {
    const [cap] = this.rubber(n);
    const plan = planScores(this.shownScores(n, cap), wanted, this.overwrite);
    let replacing = "";
    switch (plan.kind) {
      case "done":
        return "already set";
      case "conflict":
        throw new StopError(
          `rubber ${n}: already shows ${plan.found}, not ${formatGames(wanted)} (tick Overwrite to replace it)`,
        );
      case "fill":
        break;
      case "replace":
        replacing = ` (replacing ${plan.found})`;
        break;
      default:
        assertNever(plan);
    }
    if (this.dryRun) return `dry run ok${replacing}`;
    const title = cap.querySelector<HTMLInputElement>(SEL.rubberTitle)?.value ?? "";
    const firstNames = [...cap.querySelectorAll<HTMLTextAreaElement>("textarea")].map(
      (t) => t.value.split(",")[0]?.trim() ?? "",
    );
    if (firstNames.length !== 2 || !firstNames.every(Boolean))
      throw new StopError(`rubber ${n}: fill both pairs before scores`);

    this.click(cap.querySelector(SEL.scoreBtn), "SCORES button");
    const modal = await this.modal();
    const text = norm(textOf(modal));
    if (!text.startsWith("scores") || !text.includes(norm(title)) || !firstNames.every((x) => text.includes(norm(x)))) {
      throw new StopError(`rubber ${n}: scores popup is not for ${title}`);
    }
    if ([...modal.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].some((c) => c.checked)) {
      throw new StopError("Override Scores is on; leaving this rubber for you");
    }
    const inputs = [0, 1, 2].map((i) => [
      modal.querySelectorAll<HTMLInputElement>(`input[id$="-score-oppo1-${i}"]`),
      modal.querySelectorAll<HTMLInputElement>(`input[id$="-score-oppo2-${i}"]`),
    ]);
    for (const [i, [home, away]] of inputs.entries()) {
      // check all six before typing anything
      if (home?.length !== 1 || away?.length !== 1) throw new StopError(`rubber ${n}: game ${i + 1} inputs not found`);
      if ((home[0]?.value || away[0]?.value) && !replacing)
        throw new StopError(`rubber ${n}: game ${i + 1} already has a value`);
    }
    for (const [i, [home, away]] of inputs.entries()) {
      const game = wanted[i]; // a 2-game rubber clears any old third game
      setValue(home?.[0] as HTMLInputElement, game ? String(game.home) : "");
      setValue(away?.[0] as HTMLInputElement, game ? String(game.away) : "");
    }
    await this.saveVia(buttonsLabelled(modal, SEL.okBtn, "ok"), "OK");
    if (planScores(this.shownScores(n, this.rubber(n)[0]), wanted, false).kind !== "done")
      throw new StopError(`rubber ${n}: after OK the page does not show ${formatGames(wanted)}`);
    return formatGames(wanted) + replacing;
  }
}
