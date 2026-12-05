/** Properties of the pure core, checked over generated inputs (fast-check). Generators build values through the
 * domain's own constructor (`makeGame`), so every generated game is a legal one. */

import { expect, test } from "bun:test";
import fc from "fast-check";
import {
  classifySearch,
  formatGames,
  type Game,
  gamesIn,
  homeWon,
  type Member,
  type MemberId,
  makeGame,
  norm,
  PENDING_STATUS,
  parseRubber,
  planScores,
  type RubberScore,
  type Scoring,
  whyBlocked,
} from "../src/domain";
import { RULES, save } from "./support";

const prop = <T>(arb: fc.Arbitrary<T>, check: (value: T) => void): void => fc.assert(fc.property(arb, check));

const CAPS: Record<Scoring, number> = { 21: 30, 15: 21, 25: 25 }; // written out here, not from the code under test
const scoringArb = fc.constantFrom<Scoring>(21, 15); // best of 3
const RUBBERS = 9;

/** (winner's points, loser's points) of any game that can end under `scoring`. */
const finished = (scoring: Scoring): fc.Arbitrary<[number, number]> => {
  const [target, cap] = [scoring, CAPS[scoring]];
  if (cap === target) return fc.tuple(fc.constant(target), fc.integer({ min: 0, max: target - 1 })); // 3D
  return fc.oneof(
    fc.tuple(fc.constant(target), fc.integer({ min: 0, max: target - 2 })),
    fc.integer({ min: target + 1, max: cap - 1 }).map((w) => [w, w - 2] as [number, number]),
    fc.tuple(fc.constant(cap), fc.constantFrom(cap - 2, cap - 1)),
  );
};

const game = (scoring: Scoring, homeWins: boolean): fc.Arbitrary<Game> =>
  finished(scoring).map(([w, l]) => {
    const g = homeWins ? makeGame(w, l, scoring) : makeGame(l, w, scoring);
    if (!g) throw new Error(`generator made an invalid game ${w}-${l}`);
    return g;
  });

const rubberScore = (scoring: Scoring = 21): fc.Arbitrary<RubberScore> =>
  fc
    .tuple(fc.boolean(), fc.boolean(), fc.boolean())
    .chain(
      ([winner, straight, first]): fc.Arbitrary<RubberScore> =>
        straight
          ? fc.tuple(game(scoring, winner), game(scoring, winner))
          : fc.tuple(game(scoring, first), game(scoring, !first), game(scoring, winner)),
    );

const separator = fc.constantFrom(" ", "-", " - ", ", ", ":", "/", "  ", "–", "; ");

/** A rubber as a person might type it: any separators between the numbers. */
const typed = (score: RubberScore): fc.Arbitrary<string> => {
  const numbers = score.flatMap((g) => [g.home, g.away]).map(String);
  return fc
    .array(separator, { minLength: numbers.length - 1, maxLength: numbers.length - 1 })
    .map((seps) => numbers.reduce((text, n, i) => (i === 0 ? n : text + seps[i - 1] + n), ""));
};

test("makeGame is symmetric and only accepts finished games", () =>
  prop(fc.tuple(scoringArb, fc.integer({ min: -5, max: 40 }), fc.integer({ min: -5, max: 40 })), ([scoring, h, a]) => {
    const g = makeGame(h, a, scoring);
    expect(g === null).toBe(makeGame(a, h, scoring) === null);
    if (g) {
      const [win, lose, cap] = [Math.max(h, a), Math.min(h, a), CAPS[scoring]];
      expect(win >= scoring && win <= cap && lose >= 0 && (win - lose >= 2 || win === cap)).toBe(true);
    }
  }));

test("every generated game is accepted", () =>
  prop(
    scoringArb.chain((scoring) => fc.tuple(fc.constant(scoring), game(scoring, true))),
    ([scoring, g]) => expect(makeGame(g.home, g.away, scoring)).toEqual(g),
  ));

test("a typed rubber reads back as itself, with or without its rubber number", () =>
  prop(
    fc
      .tuple(scoringArb, fc.integer({ min: 1, max: RUBBERS }))
      .chain(([scoring, n]) =>
        rubberScore(scoring).chain((s) => fc.tuple(fc.constant(scoring), fc.constant(s), fc.constant(n), typed(s))),
      ),
    ([scoring, score, n, text]) => {
      expect(parseRubber(n, text, scoring, "best3")).toEqual({ ok: true, value: score });
      expect(parseRubber(n, `${n}: ${text}`, scoring, "best3")).toEqual({ ok: true, value: score });
    },
  ));

/** A 3D rubber: exactly two games to 25, either side winning each. */
const threeDScore: fc.Arbitrary<RubberScore> = fc
  .tuple(fc.boolean(), fc.boolean())
  .chain(([a, b]) => fc.tuple(game(25, a), game(25, b)));

test("a typed 3D rubber reads back as the same two games", () =>
  prop(
    fc
      .tuple(fc.integer({ min: 1, max: 6 }), threeDScore)
      .chain(([n, s]) => fc.tuple(fc.constant(n), fc.constant(s), typed(s))),
    ([n, score, text]) => {
      expect(parseRubber(n, text, 25, "twoGames")).toEqual({ ok: true, value: score });
      expect(parseRubber(n, `${n} ${text}`, 25, "twoGames")).toEqual({ ok: true, value: score });
    },
  ));

test("anything parseRubber accepts is a complete best of 3", () =>
  prop(
    fc.tuple(fc.stringMatching(/^[0-9 ,-]{0,30}$/), fc.integer({ min: 1, max: RUBBERS }), scoringArb),
    ([text, n, scoring]) => {
      const parsed = parseRubber(n, text, scoring, "best3");
      if (!parsed.ok) return;
      const wins = parsed.value.map(homeWon);
      const last = wins[wins.length - 1];
      expect(wins.length === 2 || wins.length === 3).toBe(true);
      expect(wins.filter((w) => w === last).length).toBe(2);
    },
  ));

test("games shown on the page read back", () =>
  prop(rubberScore(), (score) => {
    expect(gamesIn(formatGames(score))).toEqual([...score]);
    expect(gamesIn(`1. 2 - 1 ${score.map((g) => `${g.home}-${g.away}`).join(", ")}`)).toEqual([...score]);
  }));

test("planScores: empty fills, same is done, different conflicts (or replaces, with overwrite)", () =>
  prop(fc.tuple(rubberScore(), rubberScore(), fc.boolean()), ([wanted, other, overwrite]) => {
    expect(planScores([], wanted, overwrite).kind).toBe("fill");
    expect(planScores(wanted, wanted, overwrite).kind).toBe("done");
    if (formatGames(other) !== formatGames(wanted))
      expect(planScores(other, wanted, overwrite)).toEqual({
        kind: overwrite ? "replace" : "conflict",
        found: formatGames(other),
      });
  }));

test("norm is idempotent", () => prop(fc.string(), (s) => expect(norm(norm(s))).toBe(norm(s))));

const personName = fc.stringMatching(/^[A-Z][a-z]{1,8}( [A-Z][a-z]{1,10}){1,2}$/);

test("one exact name is found whatever the noise, capitals, spacing or repeated answers", () =>
  prop(
    fc.tuple(personName, fc.array(personName, { maxLength: 6 }), fc.integer({ min: 1, max: 3 })),
    ([name, noise, repeats]) => {
      const others: Member[] = noise
        .filter((n) => norm(n) !== norm(name))
        .map((n, i) => ({ id: String(i) as MemberId, name: n }));
      const wanted: Member = { id: "me" as MemberId, name: name.toUpperCase().replace(" ", "  ") };
      const answers = Array.from({ length: repeats }, () => [...others, wanted]);
      expect(classifySearch(name, answers)).toEqual({ kind: "one", member: wanted });
    },
  ));

test("the guard refuses any save that changes the status", () =>
  prop(
    fc.integer().filter((s) => s !== PENDING_STATUS),
    (status) => expect(whyBlocked(save({ Status: status }), RULES)).toBe("notPending"),
  ));

test("the guard never allows a save with odd arguments, and never throws", () =>
  prop(fc.jsonValue(), (junk) => {
    const b = JSON.stringify({
      payload: { commands: [{ Service: "Tournament", Method: "SaveMatches", Arguments: junk }] },
    });
    expect(whyBlocked(b, RULES)).not.toBeNull();
  }));
