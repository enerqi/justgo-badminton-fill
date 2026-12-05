/** The "Fill results" panel. Lives in a shadow root so the site's CSS and ours cannot affect each other. */

import { fixtureRows, SEL, StopError, textOf } from "./dom";
import {
  type AuditEntry,
  addToPool,
  DISCIPLINES,
  type Discipline,
  describe,
  describeScoring,
  explain,
  type FillInput,
  type FixtureHeader,
  type Format,
  type FormProblem,
  formatOf,
  guessDiscipline,
  MIN_FIXTURES,
  makeLineup,
  norm,
  ok,
  parseDiscipline,
  parseHeader,
  parsePool,
  parseScores,
  parseScoring,
  type Result,
  type Side,
  scoringFor,
  teamInEvery,
} from "./domain";
import { Filler } from "./filler";
import { learnNames } from "./learner";

const STORE = "justgo-fill:v1:"; // the name before the rename: changing it would lose saved forms

interface Choice {
  rowId: string;
  header: FixtureHeader;
}

interface Saved {
  home: string[];
  away: string[];
  scores: string;
  scoring?: string; // absent in forms saved before 3x15 support
  discipline?: string; // absent in forms saved before disciplines (all open)
}

const DISCIPLINE_LABELS: Record<Discipline, string> = {
  open: "Open / men's (3 pairs, 9 rubbers)",
  mixed: "Mixed (3 pairs, 9 rubbers)",
  womens: "Women's (W1-W4, 6 rubbers)",
  "3d": "3D (M1 M2 W1 W2, 6 rubbers, 2 games to 25)",
};

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font: 13px/1.35 system-ui, sans-serif; }
.fab[hidden] { display: none; }
.fab { position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; padding: 10px 14px; border: 0;
  border-radius: 20px; background: #0b6bcb; color: #fff; cursor: pointer; box-shadow: 0 2px 8px #0004; }
.panel { position: fixed; right: 16px; top: 64px; bottom: 16px; width: 380px; z-index: 2147483000; display: none;
  flex-direction: column; gap: 8px; padding: 12px; overflow: auto; background: #fff; color: #222;
  border: 1px solid #ccc; border-radius: 8px; box-shadow: 0 4px 16px #0004; }
.panel.open { display: flex; }
h2 { margin: 0; font-size: 15px; font-weight: 600; display: flex; justify-content: space-between; }
label { font-weight: 600; }
select, input, textarea, button { width: 100%; padding: 4px 6px; border: 1px solid #bbb; border-radius: 4px; }
textarea { font-family: ui-monospace, Consolas, monospace; resize: vertical; }
.pairs { display: grid; grid-template-columns: 48px 1fr 1fr; gap: 4px; align-items: center; }
.pairs.single { grid-template-columns: 48px 1fr; }
.tick { display: flex; gap: 6px; align-items: center; font-weight: 400; }
.tick input { width: auto; }
.row { display: flex; gap: 6px; }
.row button { cursor: pointer; background: #f3f3f3; transition: background-color .12s, box-shadow .12s, transform .05s; }
.row button:hover:not(:disabled) { background: #e2e2e2; border-color: #999; }
.row button.primary { background: #0b6bcb; color: #fff; border-color: #0b6bcb; }
.row button.primary:hover:not(:disabled) { background: #0957a6; border-color: #0957a6; }
.row button:active:not(:disabled) { transform: translateY(1px); box-shadow: inset 0 2px 3px #0003; }
button:focus-visible, select:focus-visible, input:focus-visible, textarea:focus-visible {
  outline: 2px solid #0b6bcb; outline-offset: 1px; }
button:disabled { opacity: .5; cursor: progress; }
.close { width: auto; border: 0; background: none; cursor: pointer; font-size: 16px; border-radius: 4px; }
.close:hover { background: #eee; }
.fab:hover { background: #0957a6; }
.fab:active { transform: translateY(1px); }
pre { margin: 0; min-height: 80px; flex: 1; overflow: auto; white-space: pre-wrap; background: #f7f7f7;
  border: 1px solid #ddd; border-radius: 4px; padding: 6px; font: 12px/1.35 ui-monospace, Consolas, monospace; }
.hint { color: #666; font-size: 12px; }
`;

export function mountPanel(): void {
  const host = document.createElement("div");
  host.id = "justgo-badminton-fill";
  document.body.append(host);
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
<style>${CSS}</style>
<button class="fab" type="button">Fill results</button>
<div class="panel">
  <h2>Fill match results <button class="close" type="button" title="Close">&times;</button></h2>
  <label>Pending home fixture</label>
  <div class="row"><select class="fixture"></select><button class="refresh" type="button" style="width:auto">&#x21bb;</button></div>
  <label>Discipline</label>
  <select class="discipline">${DISCIPLINES.map((d) => `<option value="${d}">${DISCIPLINE_LABELS[d]}</option>`).join("")}</select>
  <label>Home (left)</label>
  <div class="pairs home"></div>
  <label>Away (right)</label>
  <div class="pairs away"></div>
  <label>Scores, home first, one line per rubber</label>
  <div class="row games-to"><span class="hint" style="flex:1;align-self:center">Games to</span><select class="scoring" style="width:auto">
    <option value="21">21 (capped at 30)</option><option value="15">15 (capped at 21)</option></select></div>
  <textarea class="scores" rows="9"></textarea>
  <div class="hint">Names exactly as on JustGo ("Jonathan", not "Jon"). Nothing is ever submitted: you review and Submit.</div>
  <label class="tick"><input class="overwrite" type="checkbox"> Overwrite players or scores that differ (to correct a mistake)</label>
  <div class="row">
    <button class="check" type="button">Check</button>
    <button class="dry" type="button">Dry run</button>
    <button class="fill primary" type="button">Fill</button>
  </div>
  <div class="row"><button class="learn" type="button" title="Opens and closes each finished fixture to read its players; saves nothing">Learn names from finished fixtures</button></div>
  <pre class="log"></pre>
</div>`;

  const $ = <T extends Element>(sel: string): T => {
    const el = root.querySelector<T>(sel);
    if (!el) throw new Error(`panel element ${sel} missing`);
    return el;
  };
  const panel = $<HTMLDivElement>(".panel");
  const select = $<HTMLSelectElement>(".fixture");
  const scores = $<HTMLTextAreaElement>(".scores");
  const scoring = $<HTMLSelectElement>(".scoring");
  const discipline = $<HTMLSelectElement>(".discipline");
  const overwrite = $<HTMLInputElement>(".overwrite");
  const logBox = $<HTMLPreElement>(".log");
  const actions = [".check", ".dry", ".fill", ".refresh", ".learn"].map((s) => $<HTMLButtonElement>(s));
  const homeGrid = $<HTMLDivElement>(".pairs.home");
  const awayGrid = $<HTMLDivElement>(".pairs.away");
  let homeInputs: HTMLInputElement[] = [];
  let awayInputs: HTMLInputElement[] = [];
  let choices: Choice[] = [];
  let ourTeam = "";
  let lastExpanded = ""; // row id of the fixture clicked last (its bar or its editor)
  let shown = ""; // the select value the form shows: saved before the select moves on
  const homeList = Object.assign(document.createElement("datalist"), { id: "pool-home" });
  const awayList = Object.assign(document.createElement("datalist"), { id: "pool-away" });
  root.append(homeList, awayList);

  /** The season is the JustGo tournament the page shows (?id=499): a new season starts a new pool. */
  const season = new URLSearchParams(location.search).get("id") ?? location.pathname;
  const poolKey = (team: string): string => `${STORE}pool:${season}:${norm(team)}`;
  /** A setting (discipline, games to) for our team: this season's choice, else the team's last one in any season
   * (a team keeps its discipline; scoring may change between seasons, so a new season shows the last and you check). */
  const setting = (name: string): string | null =>
    localStorage.getItem(`${STORE}${name}:${season}:${ourTeam}`) ?? localStorage.getItem(`${STORE}${name}:${ourTeam}`);
  const keepSetting = (name: string, value: string): void => {
    localStorage.setItem(`${STORE}${name}:${season}:${ourTeam}`, value);
    localStorage.setItem(`${STORE}${name}:${ourTeam}`, value);
  };
  const showPool = (list: HTMLDataListElement, team: string): void => {
    list.replaceChildren(
      ...parsePool(localStorage.getItem(poolKey(team))).map((e) =>
        Object.assign(document.createElement("option"), { value: e.name }),
      ),
    );
  };
  const remember = (header: FixtureHeader, confirmed: { home: Iterable<string>; away: Iterable<string> }): void => {
    for (const side of ["home", "away"] as const) {
      const names = [...confirmed[side]];
      if (!names.length) continue;
      const key = poolKey(header[side]);
      localStorage.setItem(key, JSON.stringify(addToPool(parsePool(localStorage.getItem(key)), names, header.day)));
    }
  };

  const currentDiscipline = (): Discipline => parseDiscipline(discipline.value) ?? "open";

  /** Name inputs and score hints for the chosen discipline. */
  const layout = (): void => {
    const d = currentDiscipline();
    const fmt = formatOf(d);
    homeInputs = nameInputs(homeGrid, "home", fmt, homeList.id);
    awayInputs = nameInputs(awayGrid, "away", fmt, awayList.id);
    $<HTMLDivElement>(".games-to").style.display = d === "3d" ? "none" : "";
    scores.rows = fmt.rubbers;
    scores.placeholder =
      fmt.rule === "twoGames"
        ? "25 18 23 25\n25 21 25 24\n...\n(two games per rubber; leave empty to fill names only)"
        : "18 21 21 16 21 18\n21 16 20 22 18 21\n...\n(leave empty to fill names only)";
  };

  const log = (message: string): void => {
    logBox.textContent += `${message}\n`;
    logBox.scrollTop = logBox.scrollHeight;
    console.info("[justgo-badminton-fill]", message);
  };

  const refresh = (): void => {
    const rows = fixtureRows();
    const all = rows.flatMap((row) => {
      const header = parseHeader(textOf(row));
      return header ? [{ rowId: row.id, header }] : [];
    });
    ourTeam = teamInEvery(all.map((c) => c.header)) ?? "";
    choices = all.filter((c) => c.header.status === "Pending" && (!ourTeam || norm(c.header.home) === ourTeam));
    select.replaceChildren(
      ...choices.map((c, i) =>
        Object.assign(document.createElement("option"), { value: String(i), textContent: describe(c.header) }),
      ),
    );
    logBox.textContent = "";
    if (rows.length < MIN_FIXTURES)
      log(`Only ${rows.length} fixtures on the page so far: wait for the list to load, then press ↻.`);
    if (all.length < rows.length) log(`${rows.length - all.length} fixture rows could not be read.`);
    if (!choices.length) log("No Pending home fixtures found.");
    select.value = String(Math.max(0, preferredChoice()));
    loadForm();
  };

  /** The fixture you last clicked, else one that is open on the page, else the first: -1 if none. */
  const preferredChoice = (): number => {
    const last = choices.findIndex((c) => c.rowId === lastExpanded);
    if (last >= 0) return last;
    return choices.findIndex((c) =>
      document.getElementById(c.rowId.replace("-box-", "-match-result-"))?.classList.contains("show"),
    );
  };

  /** Switch the panel to fixture `rowId` if it is one of the choices, keeping what was typed for the old one. */
  const follow = (rowId: string): void => {
    const i = choices.findIndex((c) => c.rowId === rowId);
    const choice = choices[i];
    if (!choice || i === Number(select.value)) return;
    saveForm();
    select.value = String(i);
    loadForm();
    logBox.textContent = "";
    log(`Now on ${describe(choice.header)}, the fixture you opened.`);
  };

  const formKey = (): string | null => {
    const c = choices[Number(select.value)];
    return c ? `${STORE}form:${describe(c.header)}` : null;
  };

  const saveForm = (): void => {
    const key = formKey();
    const saved: Saved = {
      home: homeInputs.map((i) => i.value),
      away: awayInputs.map((i) => i.value),
      scores: scores.value,
      scoring: scoring.value,
      discipline: discipline.value,
    };
    if (key) localStorage.setItem(key, JSON.stringify(saved));
    if (ourTeam) {
      keepSetting("scoring", scoring.value);
      keepSetting("discipline", discipline.value);
    }
  };

  const loadForm = (): void => {
    shown = select.value;
    const key = formKey();
    const saved = key ? (JSON.parse(localStorage.getItem(key) ?? "null") as Saved | null) : null;
    const choice = choices[Number(select.value)];
    showPool(homeList, choice?.header.home ?? ourTeam);
    showPool(awayList, choice?.header.away ?? "");
    discipline.value =
      parseDiscipline(saved?.discipline) ??
      parseDiscipline(setting("discipline")) ??
      (saved ? "open" : guessDiscipline(ourTeam));
    overwrite.checked = false; // a choice for one run, never remembered
    layout();
    homeInputs.forEach((input, i) => {
      input.value = saved?.home[i] ?? "";
    });
    awayInputs.forEach((input, i) => {
      input.value = saved?.away[i] ?? "";
    });
    scores.value = saved?.scores ?? "";
    scoring.value = String(parseScoring(saved?.scoring ?? setting("scoring")));
  };

  const readForm = (): Result<FillInput, FormProblem> => {
    const d = currentDiscipline();
    const fmt = formatOf(d);
    const home = makeLineup(
      "home",
      fmt,
      homeInputs.map((i) => i.value),
    );
    if (!home.ok) return home;
    const away = makeLineup(
      "away",
      fmt,
      awayInputs.map((i) => i.value),
    );
    if (!away.ok) return away;
    const games = scoringFor(d, parseScoring(scoring.value));
    if (!games.ok) return games;
    const parsed = parseScores(scores.value, games.value, fmt);
    if (!parsed.ok) return parsed;
    return ok({ discipline: d, home: home.value, away: away.value, scoring: games.value, scores: parsed.value });
  };

  /** Every save, block and drop: to the console, and to localStorage so it survives a page reload. */
  const auditTo = (key: string, entries: AuditEntry[]) => (entry: AuditEntry) => {
    entries.push(entry);
    console.groupCollapsed(`[justgo-badminton-fill] ${entry.what} ${entry.reason ?? ""} ${entry.method} ${entry.url}`);
    console.info(entry);
    console.groupEnd();
    try {
      localStorage.setItem(key, JSON.stringify(entries));
    } catch {
      // storage full: the console still has it
    }
  };

  let entries: AuditEntry[] = [];
  layout();
  const go = async (mode: "check" | "dry" | "fill"): Promise<void> => {
    logBox.textContent = "";
    entries = [];
    const choice = choices[Number(select.value)];
    try {
      if (!choice) {
        log("Pick a fixture first.");
        return;
      }
      saveForm();
      const form = readForm();
      if (!form.ok) {
        log(`Check the form: ${explain(form.error)}`);
        return;
      }
      const input = form.value;
      const scored = input.scores
        ? `${input.scores.length} rubbers of scores ok, ${describeScoring(input.scoring)}`
        : "no scores (names only)";
      log(`${describe(choice.header)}: ${input.discipline}, names ok, ${scored}`);
      if (mode === "check") return;
      const replace = overwrite.checked;
      const question = `Fill and save ${describe(choice.header)} on JustGo?${replace ? "\nOVERWRITE is on: players and scores that differ will be replaced." : ""}\n(It will not submit.)`;
      if (mode === "fill" && !window.confirm(question)) return;
      actions.forEach((b) => {
        b.disabled = true;
      });
      running = true; // the panel stays open while a run works, whatever the page does
      const key = `${STORE}audit:last`;
      entries = [];
      const onAudit = auditTo(key, entries);
      localStorage.removeItem(key);
      const filler = new Filler(
        choice.rowId,
        choice.header,
        input,
        { dryRun: mode === "dry", overwrite: replace },
        log,
        onAudit,
      );
      try {
        await filler.run();
      } finally {
        remember(choice.header, filler.confirmed); // names confirmed before a stop are still right
        loadForm();
      }
    } catch (e) {
      log(`STOPPED: ${e instanceof StopError ? e.message : String(e)}`);
      if (!(e instanceof StopError)) console.error(e);
    } finally {
      actions.forEach((b) => {
        b.disabled = false;
      });
      running = false;
      if (entries.length) {
        const count = (what: AuditEntry["what"]) => entries.filter((e) => e.what === what).length;
        log(
          `Audit: ${count("saved")} saved, ${count("blocked")} blocked, ${count("dropped")} dropped; ` +
            `details in the console and localStorage "${STORE}audit:last".`,
        );
      }
    }
  };

  // The button shows only while the page lists fixtures. Workbench.mvc/Show hosts many JustGo pages, and switching
  // tabs (Fixtures, Standings, ...) changes the page without a reload, so it watches the page rather than the URL.
  const fab = $<HTMLButtonElement>(".fab");
  let running = false;
  let pending = 0;
  const showWhenFixtures = (): void => {
    pending = 0;
    const listed = fixtureRows().length > 0;
    fab.hidden = !listed;
    if (!listed && !running) panel.classList.remove("open");
  };
  showWhenFixtures();
  new MutationObserver(() => {
    if (!pending) pending = window.setTimeout(showWhenFixtures, 300); // one check per burst of changes
  }).observe(document.body, { childList: true, subtree: true });

  // Follow the fixture you open on the page: the panel then means the one in front of you.
  document.addEventListener(
    "click",
    (e) => {
      // Any click in a fixture: its bar (the arrow or anywhere else that toggles it) or its open editor.
      const row = (e.target as Element | null)?.closest?.(SEL.fixtureRow);
      if (!(row instanceof HTMLElement) || !row.querySelector(SEL.expandBtn)) return;
      // A click on the bar may close the fixture as well as open it: follow it only if it ends up open, once
      // Bootstrap's open/close animation ("collapsing") is over.
      const editor = document.getElementById(row.id.replace("-box-", "-match-result-"));
      const settle = (tries: number): void => {
        if (editor?.classList.contains("collapsing") && tries > 0) {
          window.setTimeout(() => settle(tries - 1), 100);
          return;
        }
        if (!editor?.classList.contains("show")) return;
        lastExpanded = row.id;
        if (panel.classList.contains("open") && !running) follow(row.id);
      };
      window.setTimeout(() => settle(20), 50);
    },
    true,
  );

  $(".fab").addEventListener("click", () => {
    panel.classList.toggle("open");
    if (panel.classList.contains("open")) refresh();
  });
  $(".close").addEventListener("click", () => panel.classList.remove("open"));
  $(".refresh").addEventListener("click", refresh);
  select.addEventListener("change", () => {
    const next = select.value;
    select.value = shown;
    saveForm(); // what was typed for the fixture being left
    select.value = next;
    loadForm();
  });
  discipline.addEventListener("change", () => {
    const [home, away] = [homeInputs.map((i) => i.value), awayInputs.map((i) => i.value)];
    layout(); // keeps what was typed, as far as the new layout has room
    homeInputs.forEach((input, i) => {
      input.value = home[i] ?? "";
    });
    awayInputs.forEach((input, i) => {
      input.value = away[i] ?? "";
    });
  });
  $(".check").addEventListener("click", () => go("check"));
  $(".dry").addEventListener("click", () => go("dry"));
  $(".fill").addEventListener("click", () => go("fill"));
  $(".learn").addEventListener("click", async () => {
    logBox.textContent = "";
    entries = [];
    actions.forEach((b) => {
      b.disabled = true;
    });
    running = true;
    try {
      const learned = await learnNames(log, auditTo(`${STORE}audit:last`, entries));
      for (const fixture of learned) remember(fixture.header, fixture);
      const teams = new Set(learned.flatMap((f) => [norm(f.header.home), norm(f.header.away)]));
      log(`Done: names from ${learned.length} fixtures, ${teams.size} teams. Name boxes now suggest them.`);
    } catch (e) {
      log(`STOPPED: ${e instanceof StopError ? e.message : String(e)}`);
      if (!(e instanceof StopError)) console.error(e);
    } finally {
      running = false;
      actions.forEach((b) => {
        b.disabled = false;
      });
      loadForm(); // refreshes the suggestion lists
    }
  });
}

/** One row per lineup slot: "Pair 1" with two name inputs, or "W1" with one. Replaces the grid's contents. */
function nameInputs(grid: HTMLElement, side: Side, fmt: Format, list: string): HTMLInputElement[] {
  grid.replaceChildren();
  grid.classList.toggle("single", fmt.namesPerSlot === 1);
  const inputs: HTMLInputElement[] = [];
  for (const slot of fmt.slots) {
    grid.append(Object.assign(document.createElement("span"), { textContent: slot }));
    for (let n = 1; n <= fmt.namesPerSlot; n++) {
      const placeholder = fmt.namesPerSlot === 1 ? `${side} ${slot}` : `${side} ${slot} player ${n}`;
      const input = Object.assign(document.createElement("input"), { placeholder, autocomplete: "off" });
      input.setAttribute("list", list); // suggestions: this season's confirmed players for the side's team
      grid.append(input);
      inputs.push(input);
    }
  }
  return inputs;
}
