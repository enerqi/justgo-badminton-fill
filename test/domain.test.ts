/** Named examples for the pure core: the edge cases worth pinning down by hand. Properties are in
 * domain.property.test.ts. */

import { describe, expect, test } from "bun:test";
import {
  addToPool,
  classifySearch,
  explain,
  type FormProblem,
  formatOf,
  type Game,
  gamesIn,
  guessDiscipline,
  type IsoDate,
  isoDate,
  judgeRequest,
  type Member,
  type MemberId,
  makeGame,
  makeLineup,
  membersIn,
  type Pair,
  type Points,
  pairNames,
  parseHeader,
  parsePairing,
  parsePool,
  parseRubber,
  parseScores,
  planNames,
  playersFor,
  type Scoring,
  type Slot,
  sameFixture,
  scoringFor,
  searchQuery,
  type TeamName,
  teamInEvery,
  whyBlocked,
} from "../src/domain";
import { body, KEY, RULES, save } from "./support";

const g = (home: number, away: number): Game => ({ home: home as Points, away: away as Points });

describe("games", () => {
  test.each<[Scoring, number, number, boolean]>([
    [21, 21, 19, true],
    [21, 21, 0, true],
    [21, 22, 20, true],
    [21, 29, 27, true],
    [21, 30, 29, true],
    [21, 30, 28, true],
    [21, 21, 20, false],
    [21, 23, 20, false],
    [21, 30, 27, false],
    [21, 31, 29, false],
    [21, 20, 18, false],
    [21, 15, 10, false],
    [21, 21, -1, false],
    [21, 21, 1.5, false],
    [15, 15, 13, true],
    [15, 15, 0, true],
    [15, 16, 14, true],
    [15, 20, 18, true],
    [15, 21, 19, true],
    [15, 21, 20, true], // 20-all: the next point wins
    [15, 15, 14, false],
    [15, 17, 14, false],
    [15, 21, 18, false],
    [15, 22, 20, false],
    [15, 21, 15, false],
    [15, 14, 12, false],
  ])("to %d: %d-%d -> %p", (scoring, h, a, valid) => {
    expect(makeGame(h, a, scoring) !== null).toBe(valid);
    expect(makeGame(a, h, scoring) !== null).toBe(valid);
  });
});

describe("parseRubber", () => {
  const three = [g(18, 21), g(21, 16), g(21, 18)];
  test.each([
    "18-21 21-16 21-18",
    "18 21, 21 16, 21 18",
    "18 21 21 16 21 18",
    "1: 18 21 21 16 21 18",
    "18:21 21/16 21–18",
    "18-21 21-16 21-18  # deuce-free",
  ])("reads %p", (text) => {
    expect(parseRubber(1, text, 21, "best3")).toEqual({ ok: true, value: three as never });
  });

  test.each([
    ["21-20 21-1", { kind: "invalidGame", rubber: 1, home: 21, away: 20, scoring: 21 }],
    ["21-15 15-21", { kind: "incomplete", rubber: 1, text: "21-15 15-21" }],
    ["21-1 21-2 21-3", { kind: "incomplete", rubber: 1, text: "21-1 21-2 21-3" }],
    ["2 21 16 20 22", { kind: "unreadable", rubber: 1, text: "2 21 16 20 22", rule: "best3" }],
    ["2² 0 21 0", { kind: "unreadable", rubber: 1, text: "2² 0 21 0", rule: "best3" }],
    ["", { kind: "unreadable", rubber: 1, text: "", rule: "best3" }],
  ])("rejects %p", (text, problem) => {
    expect(parseRubber(1, text, 21, "best3")).toEqual({ ok: false, error: problem as never });
  });

  test("3x15", () => {
    expect(parseRubber(1, "15-13 19-21 21-20", 15, "best3")).toEqual({
      ok: true,
      value: [g(15, 13), g(19, 21), g(21, 20)],
    });
    expect(parseRubber(1, "15-13 15-10", 21, "best3").ok).toBe(false);
    expect(parseRubber(1, "21-15 21-10", 15, "best3").ok).toBe(false);
  });

  test("3D: two games to 25, no setting, a 1-1 rubber is complete", () => {
    expect(parseRubber(2, "24-25, 25-21", 25, "twoGames")).toEqual({ ok: true, value: [g(24, 25), g(25, 21)] });
    expect(parseRubber(2, "2: 25 24 25 0", 25, "twoGames")).toEqual({ ok: true, value: [g(25, 24), g(25, 0)] });
    expect(parseRubber(2, "26-24 25-0", 25, "twoGames")).toEqual({
      ok: false,
      error: { kind: "invalidGame", rubber: 2, home: 26, away: 24, scoring: 25 },
    });
    expect(parseRubber(2, "25-1 25-2 25-3", 25, "twoGames")).toEqual({
      ok: false,
      error: { kind: "unreadable", rubber: 2, text: "25-1 25-2 25-3", rule: "twoGames" },
    });
  });
});

describe("parseScores", () => {
  const open = formatOf("open");
  test("empty means no scores", () =>
    expect(parseScores("\n  \n# nothing\n", 21, open)).toEqual({ ok: true, value: null }));
  test("needs all nine", () =>
    expect(parseScores("21 0 21 0\n21 0 21 0", 21, open)).toEqual({
      ok: false,
      error: { kind: "rubberCount", found: 2, expected: 9 },
    }));
  test("nine lines", () => {
    const parsed = parseScores(Array.from({ length: 9 }, () => "21 0 21 0").join("\n"), 21, open);
    expect(parsed.ok && parsed.value?.length).toBe(9);
  });
  test("women's and 3D need six", () => {
    const six = Array.from({ length: 6 }, () => "21 0 21 0").join("\n");
    expect(parseScores(six, 21, formatOf("womens")).ok).toBe(true);
    expect(parseScores(six, 21, open).ok).toBe(false);
    expect(parseScores(six.replaceAll("21", "25"), 25, formatOf("3d")).ok).toBe(true);
  });
});

describe("disciplines", () => {
  test("guessDiscipline from the team name", () => {
    expect(guessDiscipline("north abingdon 3d a")).toBe("3d");
    expect(guessDiscipline("North Abingdon Womens A")).toBe("womens");
    expect(guessDiscipline("Gosford Hill Ladies")).toBe("womens");
    expect(guessDiscipline("North Abingdon Mixed A")).toBe("mixed");
    expect(guessDiscipline("North Abingdon Open A")).toBe("open");
  });
  test("scoringFor: 3D is always 25, 25 is only 3D", () => {
    expect(scoringFor("3d", 21)).toEqual({ ok: true, value: 25 });
    expect(scoringFor("womens", 15)).toEqual({ ok: true, value: 15 });
    expect(scoringFor("open", 25).ok).toBe(false);
  });
});

test("gamesIn ignores the spaced rubber score, refuses more than three", () => {
  expect(gamesIn("1. 2 - 1 18-21, 21-16, 21-18")).toEqual([g(18, 21), g(21, 16), g(21, 18)]);
  expect(gamesIn("21-0 21-0 21-0 21-0")).toBeNull();
});

const slot = (s: string): Slot => s as Slot;

test("makeLineup: pairs", () => {
  const six = ["Tom Archer", " Sam Fletcher ", "Lee Chandler", "Raj Patel", "Owen Price", "Ian Moss"];
  const lineup = makeLineup("home", formatOf("open"), six);
  expect(lineup.ok && lineup.value.get(slot("Pair 1"))).toEqual(["Tom Archer", "Sam Fletcher"] as never);
  expect(makeLineup("away", formatOf("open"), [...six.slice(0, 5), " "])).toEqual({
    ok: false,
    error: { kind: "nameBlank", side: "away", slot: slot("Pair 3") },
  });
});

test("makeLineup and playersFor: players who swap partners", () => {
  const lineup = makeLineup("home", formatOf("womens"), ["Anna Fox", "Beth Hart", "Cara Lane", "Dee Ward"]);
  if (!lineup.ok) throw new Error("lineup");
  expect(playersFor(lineup.value, [slot("W1"), slot("W3")])).toEqual(["Anna Fox", "Cara Lane"] as never);
  expect(playersFor(lineup.value, [slot("M1"), slot("W1")])).toBeNull(); // no M1 in a women's lineup
  expect(playersFor(lineup.value, [slot("W1")])).toBeNull(); // one player is not a pair
  expect(makeLineup("home", formatOf("3d"), ["A", "B", "C"]).ok).toBe(false);
});

test.each<FormProblem>([
  { kind: "unreadable", rubber: 1, text: "x", rule: "best3" },
  { kind: "unreadable", rubber: 1, text: "x", rule: "twoGames" },
  { kind: "scoringNotFor", discipline: "open", scoring: 25 },
  { kind: "invalidGame", rubber: 1, home: 21, away: 20, scoring: 15 },
  { kind: "incomplete", rubber: 1, text: "x" },
  { kind: "rubberCount", found: 2, expected: 9 },
  { kind: "nameBlank", side: "home", slot: slot("W2") },
])("explain %p", (problem) => expect(explain(problem)).toBeTruthy());

describe("the page", () => {
  const text =
    "Pending\nNorth Abingdon Open A\n0 - 0\nWindrush Open B\n ABINGDON SCHOOL AND SPORTS CENTRE\n 30/11/2026  20:00\nEdit Match Results";
  test("parseHeader", () => {
    expect(parseHeader(text)).toEqual({ status: "Pending", ...KEY });
    expect(parseHeader("Pending\nA\nB")).toBeNull();
    expect(parseHeader(text.replace("30/11", "31/11"))).toBeNull();
  });
  test("sameFixture ignores case and spacing but not partial names or order", () => {
    const h = parseHeader(text);
    expect(sameFixture(h, KEY)).toBe(true);
    expect(sameFixture(h, { ...KEY, home: "north abingdon  open a" as TeamName })).toBe(true);
    expect(sameFixture(h, { ...KEY, home: "North Abingdon Open" as TeamName })).toBe(false);
    expect(sameFixture(h, { ...KEY, home: KEY.away, away: KEY.home })).toBe(false);
    expect(sameFixture(h, { ...KEY, day: "2026-12-01" as IsoDate })).toBe(false);
    expect(sameFixture(null, KEY)).toBe(false);
  });
  test("isoDate", () => {
    expect(isoDate("30/11/2026")).toBe("2026-11-30" as IsoDate);
    expect(isoDate("31/11/2026")).toBeNull();
  });
  test("parsePairing", () => {
    expect(parsePairing("Pair 2 v Pair 3")).toEqual({ home: [slot("Pair 2")], away: [slot("Pair 3")] });
    expect(parsePairing("W1+W3 v W2+W4")).toEqual({ home: [slot("W1"), slot("W3")], away: [slot("W2"), slot("W4")] });
    expect(parsePairing(" m1 + w1  v M2+W2 ")).toEqual({
      home: [slot("M1"), slot("W1")],
      away: [slot("M2"), slot("W2")],
    });
    expect(parsePairing("Pair 1 v Pair 1 (rescheduled)")).toBeNull();
    expect(parsePairing("W1 v W2")).toBeNull();
  });
  test("teamInEvery", () => {
    const h = { status: "Pending", ...KEY };
    expect(teamInEvery([h, { ...h, home: "Thame B" as TeamName, away: KEY.home }])).toBe("north abingdon open a");
    expect(teamInEvery([h])).toBeNull(); // both teams are in the only fixture
    expect(teamInEvery([])).toBeNull();
  });

  const pair = ["Jonathan Example", "Priya Sample"] as unknown as Pair;
  test.each([
    ["", { kind: "fill" }],
    ["Jonathan  Example,\nPriya Sample", { kind: "done" }],
    ["priya sample, jonathan example", { kind: "done" }],
    ["Jonathan Example", { kind: "conflict", found: "Jonathan Example" }],
    ["Ben Wheatcroft,\nRobin Lowe", { kind: "conflict", found: "Ben Wheatcroft, Robin Lowe" }],
  ])("planNames %p", (field, plan) => {
    expect(planNames(field, pair, false)).toEqual(plan as never);
    const replaced = plan.kind === "conflict" ? { ...plan, kind: "replace" } : plan;
    expect(planNames(field, pair, true)).toEqual(replaced as never);
  });
});

describe("name search", () => {
  const m = (id: string, name: string): Member => ({ id: id as MemberId, name });
  test("none or several", () => {
    const answer = [m("1", "Ben Wheatcroft"), m("2", "Ben Wheatley")];
    expect(classifySearch("Ben Wheat", [answer])).toEqual({
      kind: "none",
      similar: ["Ben Wheatcroft", "Ben Wheatley"],
    });
    const twins = [m("1", "Sam Lee"), m("2", "Sam  Lee")];
    expect(classifySearch("sam lee", [twins])).toEqual({ kind: "several", members: twins });
  });
  test("membersIn", () => {
    const answer = JSON.stringify([{ Result: [{ DocId: 12, Name: "Jonathan  Example" }, { DocId: "13" }] }]);
    expect(membersIn(answer)).toEqual([m("12", "Jonathan  Example"), m("13", "")]);
    expect(membersIn("not json")).toEqual([]);
    expect(membersIn("{}")).toEqual([]);
  });
});

// ------------------------------------------------------------------------------------------------- network guard

const SEARCH = {
  Service: "Tournament",
  Method: "SelectTournamentEntity",
  Arguments: [499, "Member", 1, "Team", "Kel", 9],
};
const RELOAD = { Service: "Tournament", Method: "SelectMatchByParentId", Arguments: [410, 56554] };

describe("whyBlocked", () => {
  test("allows search, reload and a pending save of this fixture", () => {
    expect(whyBlocked(body(SEARCH), RULES)).toBeNull();
    expect(whyBlocked(body(RELOAD, SEARCH), RULES)).toBeNull();
    expect(whyBlocked(save(), RULES)).toBeNull();
    expect(whyBlocked(save({}, ["north abingdon open a", "Windrush  Open B"]), RULES)).toBeNull();
  });
  test.each([
    ["submit (status 13)", save({ Status: 13 }), "notPending"],
    ["other date", save({ StartDate: "2026-12-01" }), "otherDate"],
    ["date-time", save({ StartDate: "2026-11-30T19:30:00" }), "otherDate"],
    ["other teams", save({}, [KEY.home, "Thame Open B"]), "otherTeams"],
    ["one team", save({}, [KEY.home]), "otherTeams"],
    ["child of another fixture", save().replace('"ParentId":56554', '"ParentId":99'), "foreignRows"],
    ["no parent", save().replace('"ParentId":0', '"ParentId":7'), "notOneFixture"],
    ["unknown method", body({ Service: "Tournament", Method: "DeleteMatch", Arguments: [] }), "otherMethod"],
    ["search then delete", body(SEARCH, { Service: "Tournament", Method: "DeleteMatch" }), "otherMethod"],
    ["other service", body({ Service: "Member", Method: "SelectTournamentEntity" }), "otherService"],
    ["empty", "", "unreadable"],
    ["not json", "x=1", "unreadable"],
    ["no commands", body(), "unreadable"],
    ["save with no arguments", body({ Service: "Tournament", Method: "SaveMatches", Arguments: [] }), "unreadable"],
    ["save with null arguments", body({ Service: "Tournament", Method: "SaveMatches", Arguments: null }), "unreadable"],
  ])("refuses %s", (_, b, reason) => {
    expect(whyBlocked(b, RULES)).toBe(reason as never);
  });
  test("refuses saves the tool did not ask for, allows searches", () => {
    expect(whyBlocked(save(), { ...RULES, saveExpected: false })).toBe("unexpectedSave");
    expect(whyBlocked(body(SEARCH), { ...RULES, saveExpected: false })).toBeNull();
  });
  test("searchQuery", () => {
    expect(searchQuery(SEARCH)).toBe("Kel");
    expect(searchQuery(RELOAD)).toBeNull();
  });
});

const ENDPOINT_URL = "https://badmintonengland.justgo.com//WidgetService.mvc/ExecuteWidgetCommandAlt";

test.each<[string, string, string, unknown]>([
  ["POST", ENDPOINT_URL, body(SEARCH), { kind: "allow" }],
  ["POST", `${ENDPOINT_URL}?_=123`, save(), { kind: "allow" }],
  ["POST", "/WidgetService.mvc/ExecuteWidgetCommandAlt", save({ Status: 13 }), { kind: "block", reason: "notPending" }],
  ["GET", `${ENDPOINT_URL}?payload=x`, "", { kind: "block", reason: "unreadable" }],
  ["GET", "https://badmintonengland.justgo.com/Workbench.mvc/Show/81", "", { kind: "allow" }],
  ["POST", "https://badmintonengland.justgo.com/Workbench.mvc/Submit", "id=1", { kind: "block", reason: "otherWrite" }],
  ["post", "/api/fixture/1", "", { kind: "block", reason: "otherWrite" }], // relative: the page is on JustGo
  ["DELETE", "https://justgo.com/api/fixture/1", "", { kind: "block", reason: "otherWrite" }],
  ["POST", "https://www.google-analytics.com/g/collect", "v=2", { kind: "drop" }],
  ["POST", "https://justgo.com.evil.example/x", "", { kind: "drop" }],
  ["POST", "https://evil.example/WidgetService.mvc/ExecuteWidgetCommandAlt", save(), { kind: "drop" }],
])("judgeRequest %s %s", (method, url, b, verdict) => {
  expect(judgeRequest(method, url, b, RULES)).toEqual(verdict as never);
});

describe("name pool", () => {
  const d = (s: string): IsoDate => s as IsoDate;
  test("latest spelling and date per person, most recent first", () => {
    const pool = addToPool([], ["Tom Archer", "Lee Chandler"], d("2026-10-01"));
    const later = addToPool(pool, ["tom  archer", "Owen Price"], d("2026-11-30"));
    expect(later).toEqual([
      { name: "Owen Price", day: d("2026-11-30") },
      { name: "tom archer", day: d("2026-11-30") },
      { name: "Lee Chandler", day: d("2026-10-01") },
    ]);
    expect(addToPool(later, ["Lee Chandler"], d("2026-09-01"))).toEqual(later); // an older fixture changes nothing
    expect(addToPool([], ["A", "B", "C"], d("2026-10-01"), 2)).toHaveLength(2);
  });
  test("parsePool drops anything malformed", () => {
    expect(parsePool(null)).toEqual([]);
    expect(parsePool("not json")).toEqual([]);
    expect(parsePool('[{"name":"A B","day":"2026-11-30"},{"name":1},{"name":"C","day":"30/11/2026"}]')).toEqual([
      { name: "A B", day: d("2026-11-30") },
    ]);
  });
});

test("pairNames reads a finished fixture's pair", () => {
  expect(pairNames("Tom Archer,Sam  Fletcher")).toEqual(["Tom Archer", "Sam Fletcher"]);
  expect(pairNames(" Tom Archer , ")).toEqual(["Tom Archer"]);
  expect(pairNames("")).toEqual([]);
});
