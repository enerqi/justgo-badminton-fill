/** Builders shared by the test files: the 30 Nov 2026 fixture and request bodies shaped like the site's. */

import type { FixtureKey, GuardRules, IsoDate, TeamName } from "../src/domain";

export const KEY: FixtureKey = {
  day: "2026-11-30" as IsoDate,
  home: "North Abingdon Open A" as TeamName,
  away: "Windrush Open B" as TeamName,
};
export const RULES: GuardRules = { fixture: KEY, saveExpected: true };

export const body = (...commands: unknown[]): string => JSON.stringify({ payload: { commands }, paths: ["commands"] });

export const save = (over: Record<string, unknown> = {}, teams: string[] = [KEY.home, KEY.away]): string =>
  body({
    Id: 1,
    Service: "Tournament",
    Method: "SaveMatches",
    Arguments: [
      [
        {
          Id: 56554,
          ParentId: 0,
          Status: 2,
          StartDate: "2026-11-30",
          Participants: [{ Key: "Default Role", Value: teams.map((Name) => ({ Name })) }],
          ...over,
        },
        { Id: 60398, ParentId: 56554, Name: "Pair 1 v Pair 1" },
      ],
    ],
  });
