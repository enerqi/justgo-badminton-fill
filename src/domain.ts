/**
 * The domain of filling one JustGo league fixture: what the user asks for, what the page shows, and the decisions
 * between the two. Types first, read top to bottom; then the pure functions over them. No DOM, no network: the
 * filler (filler.ts) and network guard (guard.ts) do the IO and ask these functions what to do.
 *
 * A fixture is a fixed number of rubbers, each one home pair against one away pair. Which players make up a pair is
 * named by the rubber's title on the page, in terms of each side's lineup slots: "Pair 2 v Pair 3" (open and mixed:
 * three fixed pairs), "W1+W3 v W2+W4" (women's: four numbered players who swap partners), "M1+W1 v M2+W2" (3D: two
 * men and two women). The discipline says how many rubbers there are, which slots a lineup has, and how a rubber is
 * scored.
 */

export const MIN_FIXTURES = 8; // no season has had fewer; fewer rows means the list has not finished loading
export const PENDING_STATUS = 2; // server workflow status of an editable fixture; Submit moves it to 13

// ------------------------------------------------------------------------------------------------ names and ids

declare const brand: unique symbol;
/** A distinct kind of primitive: a TeamName can't be passed where a PlayerName is wanted. Free at runtime. */
type Brand<T, B extends string> = T & { readonly [brand]: B };

export type PlayerName = Brand<string, "PlayerName">; // trimmed, non-blank, as JustGo spells it ("Jonathan", not "Jon")
export type TeamName = Brand<string, "TeamName">; // trimmed, as the fixture header shows it
export type MemberId = Brand<string, "MemberId">; // JustGo's DocId for a member, as text
export type IsoDate = Brand<string, "IsoDate">; // yyyy-mm-dd, the form the server's StartDate uses
export type Points = Brand<number, "Points">; // one side's points in one game

export type Slot = Brand<string, "Slot">; // a lineup position as rubber titles name it: "Pair 1", "W3", "M2"
export type Pair = readonly [PlayerName, PlayerName];

/** One side's players by slot: two names per "Pair n" slot, one per numbered player slot. */
export type Lineup = ReadonlyMap<Slot, readonly PlayerName[]>;

export type Side = "home" | "away"; // home is always the left-hand team; we only fill home fixtures

// ------------------------------------------------------------------------------------------------- disciplines

/** open: 3 fixed pairs, 9 rubbers, best of 3. mixed: the same shape. womens: 4 players W1-W4 who swap partners,
 * 6 rubbers, best of 3 (as Oxfordshire runs it). 3d: men M1 M2 and women W1 W2, 6 rubbers of exactly two games to
 * 25 (total points). */
export type Discipline = "open" | "mixed" | "womens" | "3d";
export const DISCIPLINES: readonly Discipline[] = ["open", "mixed", "womens", "3d"];

/** best3: a complete rubber is 2-0 or 2-1. twoGames (3D): always two games, either result. */
export type RubberRule = "best3" | "twoGames";

/** What a discipline's fixture looks like on the page. */
export interface Format {
  readonly rubbers: number;
  readonly slots: readonly Slot[]; // in the order a form lists them
  readonly namesPerSlot: 1 | 2;
  readonly rule: RubberRule;
}

// ------------------------------------------------------------------------------------------------------ scores

/** One game, home points first. Typed-in games are only built by `makeGame`, which enforces the scoring rules;
 * games read back from the page are taken as JustGo shows them. */
export interface Game {
  readonly home: Points;
  readonly away: Points;
}

/**
 * The points a game is played to. A game is won by two clear up to a cap, where the next point wins.
 * 21 (cap 30): the BWF standard until 2026, kept as an approved alternate for domestic play.
 * 15 (cap 21): the BWF standard from 4 January 2027 (3x15).
 * 25 (3D only): first to 25, no setting (25-24 ends it).
 */
export type Scoring = 21 | 15 | 25;
export const SCORINGS: readonly Scoring[] = [21, 15]; // the choices for best-of-3 disciplines

/** Complete under the discipline's rubber rule. */
export type RubberScore = readonly [Game, Game] | readonly [Game, Game, Game];

// ---------------------------------------------------------------------------------------------- what we fill

/** What identifies a fixture on the page: its date and both teams, home first. */
export interface FixtureKey {
  readonly day: IsoDate;
  readonly home: TeamName;
  readonly away: TeamName;
}

export interface FillInput {
  readonly discipline: Discipline;
  readonly scoring: Scoring;
  readonly home: Lineup; // every slot of the discipline's format filled
  readonly away: Lineup;
  /** One per rubber, in the site's order; null fills names only. */
  readonly scores: readonly RubberScore[] | null;
}

// --------------------------------------------------------------------------------------------- what we read

/** The first lines of a fixture row on the page. */
export interface FixtureHeader extends FixtureKey {
  readonly status: string; // the badge: "Pending", "Awaiting Result", ...
}

/** Which slots play a rubber, from its title: ["Pair 2"] v ["Pair 3"], or ["W1", "W3"] v ["W2", "W4"]. */
export interface Pairing {
  readonly home: readonly Slot[];
  readonly away: readonly Slot[];
}

/** One row of a player search answer. */
export interface Member {
  readonly id: MemberId;
  readonly name: string;
}

// ------------------------------------------------------------------------------------------------- decisions

/** Which member a typed name means. Only "one" is usable: JustGo has many players with similar names. */
export type NameLookup =
  | { readonly kind: "one"; readonly member: Member }
  | { readonly kind: "none"; readonly similar: readonly string[] }
  | { readonly kind: "several"; readonly members: readonly Member[] };

/** What to do with one field (a pair's names, a rubber's scores). By default a field holding something else is a
 * conflict, which stops the run: nothing the tool did not put there is overwritten. With overwrite on (the user's
 * explicit choice, to correct a mistake) it is a replace instead. */
export type FieldPlan =
  | { readonly kind: "done" }
  | { readonly kind: "fill" }
  | { readonly kind: "conflict"; readonly found: string }
  | { readonly kind: "replace"; readonly found: string };

/** Why the network guard refused a request to JustGo, as shown to the user. Anything it cannot read is refused. */
export const BLOCK_REASONS = {
  unreadable: "a request the guard cannot read",
  otherWrite: "a write to a JustGo address other than the command endpoint",
  formSubmit: "a form submission",
  otherService: "a service other than Tournament",
  otherMethod: "a method other than search, reload or save",
  unexpectedSave: "a save the tool did not ask for (every save in a dry run)",
  notOneFixture: "a save that is not of exactly one fixture",
  notPending: "a save that changes the fixture's status (Submit)",
  otherDate: "a save of a fixture on another date",
  otherTeams: "a save of a fixture between other teams",
  foreignRows: "a save that touches another fixture's rubbers",
} as const;
export type BlockReason = keyof typeof BLOCK_REASONS;

export interface GuardRules {
  readonly fixture: FixtureKey;
  readonly saveExpected: boolean; // true only between the tool's own DONE/OK click and the reload confirming it
}

/** What the network guard does with one request while the tool works: let it through, block it (the run stops),
 * or drop it quietly (a write to another site, such as analytics, which cannot change JustGo). */
export type Verdict =
  | { readonly kind: "allow" }
  | { readonly kind: "block"; readonly reason: BlockReason }
  | { readonly kind: "drop" };

/** A player confirmed on JustGo for a team this season, offered as a suggestion when typing names. */
export interface PoolEntry {
  readonly name: string; // as JustGo spells it
  readonly day: IsoDate; // the latest fixture they were confirmed for
}

/** One line of the audit log: every save the guard let through, and every request it blocked or dropped. */
export interface AuditEntry {
  readonly time: string; // ISO 8601
  readonly what: "saved" | "blocked" | "dropped";
  readonly reason: string | null;
  readonly method: string;
  readonly url: string;
  readonly body: string;
}

// -------------------------------------------------------------------------------------------- input problems

export type ScoreProblem =
  | { readonly kind: "unreadable"; readonly rubber: number; readonly text: string; readonly rule: RubberRule }
  | {
      readonly kind: "invalidGame";
      readonly rubber: number;
      readonly home: number;
      readonly away: number;
      readonly scoring: Scoring;
    }
  | { readonly kind: "incomplete"; readonly rubber: number; readonly text: string }
  | { readonly kind: "rubberCount"; readonly found: number; readonly expected: number };

export type FormProblem =
  | ScoreProblem
  | { readonly kind: "nameBlank"; readonly side: Side; readonly slot: Slot }
  | { readonly kind: "scoringNotFor"; readonly discipline: Discipline; readonly scoring: Scoring };

export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };
export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

/** In the default branch of a switch over a union: compiling proves every case is handled. */
export function assertNever(x: never): never {
  throw new Error(`unhandled case: ${JSON.stringify(x)}`);
}

// ======================================================================================================= names

/** Lower case, whitespace collapsed: JustGo stores some names with double spaces ("Jonathan  Example"). */
export const norm = (s: string): string => s.split(/\s+/).filter(Boolean).join(" ").toLowerCase();

/** A player field's text, "Tom Archer,\nSam Fletcher", as normalised names. */
export const nameSet = (s: string): ReadonlySet<string> => new Set(s.split(",").map(norm).filter(Boolean));

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  a.size === b.size && [...a].every((x) => b.has(x));

// ================================================================================================= disciplines

const slots = (...names: string[]): readonly Slot[] => names.map((n) => n as Slot);
const PAIR_SLOTS = slots("Pair 1", "Pair 2", "Pair 3");

export function formatOf(discipline: Discipline): Format {
  switch (discipline) {
    case "open":
    case "mixed":
      return { rubbers: 9, slots: PAIR_SLOTS, namesPerSlot: 2, rule: "best3" };
    case "womens":
      return { rubbers: 6, slots: slots("W1", "W2", "W3", "W4"), namesPerSlot: 1, rule: "best3" };
    case "3d":
      return { rubbers: 6, slots: slots("M1", "M2", "W1", "W2"), namesPerSlot: 1, rule: "twoGames" };
    default:
      return assertNever(discipline);
  }
}

/** A team's likely discipline from its name ("North Abingdon 3D A", "... Womens A", "... Mixed A"). */
export function guessDiscipline(team: string): Discipline {
  if (/\b3d\b/i.test(team)) return "3d";
  if (/\b(women'?s?|ladies)\b/i.test(team)) return "womens";
  if (/\bmixed\b/i.test(team)) return "mixed";
  return "open";
}

/** "open", "3d", ... from a form or storage; anything else is null. */
export const parseDiscipline = (s: string | null | undefined): Discipline | null =>
  DISCIPLINES.find((d) => d === s) ?? null;

/** The games-to setting a discipline plays: 3D is always 25; the others take the chosen 21 or 15. */
export function scoringFor(discipline: Discipline, chosen: Scoring): Result<Scoring, FormProblem> {
  if (discipline === "3d") return ok(25);
  return chosen === 25 ? err({ kind: "scoringNotFor", discipline, scoring: chosen }) : ok(chosen);
}

/** Names from a form, `namesPerSlot` per slot in the format's slot order; a blank one is a problem. */
export function makeLineup(side: Side, fmt: Format, names: readonly string[]): Result<Lineup, FormProblem> {
  const trimmed = names.map((n) => n.trim());
  const lineup = new Map<Slot, readonly PlayerName[]>();
  for (const [i, slot] of fmt.slots.entries()) {
    const mine = trimmed.slice(i * fmt.namesPerSlot, (i + 1) * fmt.namesPerSlot);
    if (mine.length !== fmt.namesPerSlot || !mine.every(Boolean)) return err({ kind: "nameBlank", side, slot });
    lineup.set(slot, mine as PlayerName[]);
  }
  return ok(lineup);
}

/** The two players a rubber title's slots name ("Pair 2", or "W1" and "W3"); null if the lineup has no such slot
 * or they don't make exactly two players. */
export function playersFor(lineup: Lineup, slotsNamed: readonly Slot[]): Pair | null {
  if (!slotsNamed.every((s) => lineup.has(s))) return null;
  const names = slotsNamed.flatMap((s) => lineup.get(s) ?? []);
  const [a, b] = names;
  return names.length === 2 && a !== undefined && b !== undefined ? [a, b] : null;
}

/**
 * A team's name pool with `names` added for the fixture on `day`: one entry per person (capitals and spacing
 * ignored), keeping the spelling and date of their latest fixture; most recent first, then by name, at most `cap`.
 */
export function addToPool(pool: readonly PoolEntry[], names: readonly string[], day: IsoDate, cap = 80): PoolEntry[] {
  const byPerson = new Map<string, PoolEntry>();
  const entries = [...pool, ...names.map((name) => ({ name: name.split(/\s+/).join(" ").trim(), day }))];
  for (const entry of entries) {
    if (!entry.name) continue;
    const seen = byPerson.get(norm(entry.name));
    if (!seen || entry.day >= seen.day) byPerson.set(norm(entry.name), entry);
  }
  return [...byPerson.values()]
    .sort((a, b) => (a.day === b.day ? a.name.localeCompare(b.name) : a.day < b.day ? 1 : -1))
    .slice(0, cap);
}

/** The players in a pair as a finished fixture shows them ("Ben Sanders,Chris White"), spacing tidied. */
export const pairNames = (text: string): string[] =>
  text
    .split(",")
    .map((n) => n.split(/\s+/).join(" ").trim())
    .filter(Boolean);

/** A pool read back from storage; anything malformed is dropped rather than trusted. */
export function parsePool(json: string | null): PoolEntry[] {
  try {
    const raw: unknown = JSON.parse(json ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((e) =>
      typeof e?.name === "string" && typeof e?.day === "string" && isoDate(dayText(e.day as IsoDate)) === e.day
        ? [{ name: e.name, day: e.day as IsoDate }]
        : [],
    );
  } catch {
    return [];
  }
}

// ====================================================================================================== scores

/** The points at which the next point wins, however close the game. */
export function gameCap(scoring: Scoring): number {
  switch (scoring) {
    case 21:
      return 30;
    case 15:
      return 21;
    case 25:
      return 25; // no setting: the cap is the target
    default:
      return assertNever(scoring);
  }
}

export const describeScoring = (scoring: Scoring): string =>
  gameCap(scoring) === scoring
    ? `first to ${scoring}, no setting`
    : `${scoring} by two clear, capped at ${gameCap(scoring)}`;

/** "21" or "15" from a form or storage; anything else is the 21 default. (25 is never chosen: 3D implies it.) */
export const parseScoring = (s: string | null | undefined): Scoring => (s === "15" ? 15 : 21);

/** A game that can end under `scoring`, or null. To 21: 21-19 or less, 22-20 to 29-27, 30-28, 30-29.
 * To 15: 15-13 or less, 16-14 to 20-18, 21-19, 21-20. To 25 (3D): 25-24 or less. */
export function makeGame(home: number, away: number, scoring: Scoring): Game | null {
  const [target, cap] = [scoring, gameCap(scoring)];
  const win = Math.max(home, away);
  const lose = Math.min(home, away);
  const valid =
    Number.isInteger(home) &&
    Number.isInteger(away) &&
    ((win === target && lose >= 0 && lose <= target - 2) ||
      (win > target && win < cap && lose === win - 2) ||
      (win === cap && (lose === cap - 2 || lose === cap - 1)));
  return valid ? { home: home as Points, away: away as Points } : null;
}

export const homeWon = (game: Game): boolean => game.home > game.away;

export const formatGames = (games: readonly Game[]): string => games.map((g) => `${g.home}-${g.away}`).join(" ");

const DASHES = "–—"; // en and em dash, as phone keyboards and word processors type them
const SEPARATORS = new RegExp(`[\\s\\-${DASHES}:/,;.)xX]+`);

/**
 * One rubber's games, home score first. Separators can be mixed freely, so "18-21 21-16 21-18",
 * "18 21, 21 16, 21 18" and "18 21 21 16 21 18" are the same. A leading rubber number ("4: 21 19 ...") is dropped
 * when it equals `rubber`; anything after # is a comment.
 */
export function parseRubber(
  rubber: number,
  text: string,
  scoring: Scoring,
  rule: RubberRule,
): Result<RubberScore, ScoreProblem> {
  const counts = rule === "best3" ? [4, 6] : [4];
  const tokens = (text.split("#")[0] ?? "").split(SEPARATORS).filter(Boolean);
  if (counts.includes(tokens.length - 1) && tokens[0] === String(rubber)) tokens.shift();
  if (!counts.includes(tokens.length) || !tokens.every((t) => /^[0-9]+$/.test(t))) {
    return err({ kind: "unreadable", rubber, text: text.trim(), rule });
  }
  const games: Game[] = [];
  for (let i = 0; i < tokens.length; i += 2) {
    const [h, a] = [Number(tokens[i]), Number(tokens[i + 1])];
    const game = makeGame(h, a, scoring);
    if (!game) return err({ kind: "invalidGame", rubber, home: h, away: a, scoring });
    games.push(game);
  }
  const [g1, g2, g3] = games;
  if (g1 && g2 && !g3 && rule === "twoGames") return ok([g1, g2]);
  if (g1 && g2 && !g3 && homeWon(g1) === homeWon(g2)) return ok([g1, g2]);
  if (g1 && g2 && g3 && homeWon(g1) !== homeWon(g2)) return ok([g1, g2, g3]);
  return err({ kind: "incomplete", rubber, text: text.trim() });
}

/** The rubber lines of a scores block: blank and comment-only lines skipped. */
export const scoreLines = (block: string): string[] =>
  block.split(/\r?\n/).filter((line) => (line.split("#")[0] ?? "").trim());

/** A block with one line per rubber, in order; empty means "no scores" (null). */
export function parseScores(block: string, scoring: Scoring, fmt: Format): Result<RubberScore[] | null, ScoreProblem> {
  const lines = scoreLines(block);
  if (lines.length === 0) return ok(null);
  if (lines.length !== fmt.rubbers) return err({ kind: "rubberCount", found: lines.length, expected: fmt.rubbers });
  const scores: RubberScore[] = [];
  for (const [i, line] of lines.entries()) {
    const parsed = parseRubber(i + 1, line, scoring, fmt.rule);
    if (!parsed.ok) return parsed;
    scores.push(parsed.value);
  }
  return ok(scores);
}

/** Games a rubber shows after a save ("18-21, 21-16, 21-18"); the spaced rubber score "2 - 1" is not a game.
 * Null when there are more than 3: something else on the page looks like scores, so it can't be read. */
export function gamesIn(text: string): Game[] | null {
  const games = [...text.matchAll(/(?<![\d-])(\d{1,2})-(\d{1,2})(?![\d-])/g)].map((m) => ({
    home: Number(m[1]) as Points,
    away: Number(m[2]) as Points,
  }));
  return games.length <= 3 ? games : null;
}

export function explain(problem: FormProblem): string {
  switch (problem.kind) {
    case "unreadable":
      return `rubber ${problem.rubber}: cannot read "${problem.text}": expected ${expectedNumbers(problem.rule)}, home first`;
    case "invalidGame":
      return `rubber ${problem.rubber}: ${problem.home}-${problem.away} is not a valid game score (${describeScoring(problem.scoring)}): check the games-to setting`;
    case "incomplete":
      return `rubber ${problem.rubber}: "${problem.text}" is not a complete best-of-3 rubber`;
    case "rubberCount":
      return `scores need one line for each of the ${problem.expected} rubbers (found ${problem.found}), or none`;
    case "nameBlank":
      return `${problem.side} ${problem.slot}: names must not be blank`;
    case "scoringNotFor":
      return `games to ${problem.scoring} is not for ${problem.discipline}`;
    default:
      return assertNever(problem);
  }
}

function expectedNumbers(rule: RubberRule): string {
  switch (rule) {
    case "best3":
      return "4 or 6 numbers (2 or 3 games), e.g. 21 15 18 21 21 19";
    case "twoGames":
      return "4 numbers (two games), e.g. 25 18 23 25";
    default:
      return assertNever(rule);
  }
}

// ==================================================================================================== the page

/** "30/11/2026" -> "2026-11-30"; null unless it is a real date. */
export function isoDate(ddmmyyyy: string): IsoDate | null {
  const m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(ddmmyyyy);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? (iso as IsoDate) : null;
}

/** As the page shows it: dd/mm/yyyy. */
export const dayText = (day: IsoDate): string => day.split("-").reverse().join("/");

export const describe = (key: FixtureKey): string => `${dayText(key.day)}  ${key.home} v ${key.away}`;

/**
 * A fixture row's text starts: status, home team, score or start time, away team, venue, "dd/mm/yyyy  hh:mm"
 * (an expanded row has the editor's text after that). Null when it doesn't look like that.
 */
export function parseHeader(text: string): FixtureHeader | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const day = lines
    .slice(0, 8)
    .map((l) => isoDate(l.slice(0, 10)))
    .find((d) => d !== null);
  const [status, home, , away] = lines;
  if (!day || status === undefined || home === undefined || away === undefined) return null;
  return { status, home: home as TeamName, away: away as TeamName, day };
}

/** Whole team names, ignoring capitals and repeated spaces ("North Abingdon Open" is not "North Abingdon Open A"),
 * home on the left, and the same date. */
export const sameFixture = (header: FixtureKey | null, key: FixtureKey): boolean =>
  header !== null &&
  norm(header.home) === norm(key.home) &&
  norm(header.away) === norm(key.away) &&
  header.day === key.day;

/** Our club's team is the one in every fixture of the division; null unless exactly one team is. */
export function teamInEvery(headers: readonly FixtureHeader[]): string | null {
  const counts = new Map<string, number>();
  for (const h of headers)
    for (const t of new Set([norm(h.home), norm(h.away)])) counts.set(t, (counts.get(t) ?? 0) + 1);
  const every = [...counts].filter(([, c]) => c === headers.length).map(([t]) => t);
  return headers.length > 0 && every.length === 1 ? (every[0] ?? null) : null;
}

const PAIR_TITLE = /^Pair\s*(\d)\s+v\s+Pair\s*(\d)$/i;
const PLAYER_TITLE = /^([MW]\d)\s*\+\s*([MW]\d)\s+v\s+([MW]\d)\s*\+\s*([MW]\d)$/i;

/** The slots a rubber title names: "Pair 2 v Pair 3" or "W1+W3 v W2+W4". Null for anything else. */
export function parsePairing(title: string): Pairing | null {
  const t = title.trim();
  const pairs = PAIR_TITLE.exec(t);
  if (pairs) return { home: slots(`Pair ${pairs[1]}`), away: slots(`Pair ${pairs[2]}`) };
  const players = PLAYER_TITLE.exec(t);
  if (!players) return null;
  const [a, b, c, d] = players.slice(1).map((x) => x.toUpperCase());
  return a && b && c && d ? { home: slots(a, b), away: slots(c, d) } : null;
}

const differs = (found: string, overwrite: boolean): FieldPlan =>
  overwrite ? { kind: "replace", found } : { kind: "conflict", found };

export function planNames(fieldText: string, wanted: Pair, overwrite: boolean): FieldPlan {
  const current = nameSet(fieldText);
  if (sameSet(current, new Set(wanted.map(norm)))) return { kind: "done" };
  return current.size ? differs(fieldText.split(/\s+/).join(" ").trim(), overwrite) : { kind: "fill" };
}

export function planScores(shown: readonly Game[], wanted: RubberScore, overwrite: boolean): FieldPlan {
  if (formatGames(shown) === formatGames(wanted)) return { kind: "done" };
  return shown.length ? differs(formatGames(shown), overwrite) : { kind: "fill" };
}

// ================================================================================================== the server

const SEARCH_METHOD = "SelectTournamentEntity";
const RELOAD_METHOD = "SelectMatchByParentId";
export const SAVE_METHOD = "SaveMatches";
const SAFE_HTTP = new Set(["GET", "HEAD", "OPTIONS"]);

// biome-ignore lint/suspicious/noExplicitAny: server JSON, read field by field; anything unexpected is unreadable
type Json = any;

/** The commands a request body asks the server to run; null if it isn't a command list. */
export function commands(body: unknown): Json[] | null {
  try {
    const cmds = JSON.parse(String(body))?.payload?.commands;
    return Array.isArray(cmds) ? cmds : null;
  } catch {
    return null;
  }
}

/** The network guard's rule, null meaning allowed: player search, fixture reload, and a save of this fixture that
 * keeps it Pending. Anything it cannot read is refused (fail closed). */
export function whyBlocked(body: unknown, rules: GuardRules): BlockReason | null {
  const cmds = commands(body);
  if (!cmds?.length) return "unreadable";
  try {
    for (const c of cmds) {
      const reason = commandBlocked(c, rules);
      if (reason) return reason;
    }
    return null;
  } catch {
    return "unreadable";
  }
}

function commandBlocked(c: Json, rules: GuardRules): BlockReason | null {
  if (c?.Service !== "Tournament") return "otherService";
  if (c.Method === SEARCH_METHOD || c.Method === RELOAD_METHOD) return null;
  if (c.Method !== SAVE_METHOD) return "otherMethod";
  if (!rules.saveExpected) return "unexpectedSave";
  const rows: Json[] = c.Arguments[0];
  const parents = rows.filter((r) => r.ParentId === 0);
  const p = parents[0];
  if (parents.length !== 1 || !p) return "notOneFixture";
  if (p.Status !== PENDING_STATUS) return "notPending";
  if (p.StartDate !== rules.fixture.day) return "otherDate";
  const teams = new Set<string>();
  for (const part of p.Participants ?? []) for (const t of part.Value ?? []) teams.add(norm(String(t.Name ?? "")));
  if (!sameSet(teams, new Set([norm(rules.fixture.home), norm(rules.fixture.away)]))) return "otherTeams";
  if (!rows.every((r) => r.ParentId === 0 || r.ParentId === p.Id)) return "foreignRows";
  return null;
}

function urlOf(url: string): URL | null {
  try {
    return new URL(url, "https://badmintonengland.justgo.com/");
  } catch {
    return null;
  }
}

export function isJustGo(url: string): boolean {
  const host = urlOf(url)?.hostname ?? "";
  return host === "justgo.com" || host.endsWith(".justgo.com");
}

/** The site's one command endpoint (the page links it with a doubled slash: justgo.com//WidgetService...). */
export const isEndpoint = (url: string): boolean =>
  isJustGo(url) && /\/WidgetService\.mvc\/ExecuteWidgetCommandAlt$/.test(urlOf(url)?.pathname ?? "");

/** Every request the page makes while the tool works. Commands to the endpoint go through `whyBlocked`. Other reads
 * pass. Any other write to JustGo is blocked; a write to another site (analytics) is dropped quietly. Relative URLs
 * count as JustGo: the page is on JustGo. */
export function judgeRequest(httpMethod: string, url: string, body: unknown, rules: GuardRules): Verdict {
  if (isEndpoint(url)) {
    const reason = whyBlocked(body, rules);
    return reason === null ? { kind: "allow" } : { kind: "block", reason };
  }
  if (SAFE_HTTP.has(httpMethod.toUpperCase())) return { kind: "allow" };
  return isJustGo(url) ? { kind: "block", reason: "otherWrite" } : { kind: "drop" };
}

/** Whether a request body saves, for the audit log. */
export const isSave = (body: unknown): boolean => (commands(body) ?? []).some((c) => c?.Method === SAVE_METHOD);

/** The text a player search command searches for. */
export function searchQuery(command: Json): string | null {
  const query = command?.Method === SEARCH_METHOD ? command.Arguments?.[4] : null;
  return typeof query === "string" && query ? query : null;
}

export const isReload = (command: Json): boolean => command?.Method === RELOAD_METHOD;

/** The members in a search answer's JSON text; an unreadable answer counts as none. */
export function membersIn(answerText: string): Member[] {
  try {
    const rows = JSON.parse(answerText)?.[0]?.Result;
    if (!Array.isArray(rows)) return [];
    return rows.map((r: Json) => ({ id: String(r?.DocId) as MemberId, name: String(r?.Name ?? "") }));
  } catch {
    return [];
  }
}

/** Which member `name` means, from every answer to its search (the page often sends one search twice, so duplicates
 * are merged by member id). Whole name only, capitals and spacing ignored. */
export function classifySearch(name: string, answers: readonly (readonly Member[])[]): NameLookup {
  const exact = new Map<MemberId, Member>();
  for (const answer of answers) for (const m of answer) if (norm(m.name) === norm(name)) exact.set(m.id, m);
  const [first] = exact.values();
  if (exact.size === 1 && first) return { kind: "one", member: first };
  if (exact.size === 0) return { kind: "none", similar: [...new Set(answers.flat().map((m) => m.name))].sort() };
  return { kind: "several", members: [...exact.values()] };
}
