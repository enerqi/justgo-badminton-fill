# justgo-badminton-fill

Entering a league result on JustGo is slow. Each player plays several rubbers, so the same name is entered
again and again, and each entry is its own popup: open it, search, wait, tick the name, DONE. Then each rubber's scores are
another popup. A 9-rubber fixture is 18 player popups (36 name searches) and 9 score popups, about 27 popups in
all. It's easy to tick the wrong person when the search lists several similar names.

This userscript adds a **Fill results** panel to the Badminton England (JustGo) league _Fixtures and Results_
page. You type each player once, by their scoresheet position, and the scores as plain lines of numbers. It then
works through every popup for you, picking only exact name matches. It never submits: you review the fixture and
click Submit yourself.

Unofficial: not made or supported by JustGo or Badminton England.

<img src="docs/panel.png" alt="The Fill results panel: fixture picker, discipline, home and away players, nine lines of scores, and the Check result" width="380">

_The panel after **Check**, with made-up names. Under home Pair 3, a mock-up of the name suggestions the browser
shows as you type. The scores show some of the ways you can type them: dashes,
commas, colons or just spaces, a leading rubber number, a # comment. Mix them as you like._

## What you need

- A computer (not a phone) with Firefox, Chrome or Edge, and your JustGo login.
- About five minutes, once, to install two things: Tampermonkey (a browser add-on that runs small scripts on
  websites you choose) and this script. The script only runs on `badmintonengland.justgo.com`.

## Install

### 1. Install Tampermonkey (once per browser)

[Tampermonkey](https://www.tampermonkey.net/) is the most widely used userscript manager. It's free, and the
same in every browser.

**Firefox**: install [Tampermonkey from Firefox Add-ons](https://addons.mozilla.org/firefox/addon/tampermonkey/)
and click **Add**. Nothing else to set up.

**Chrome or Edge**: install Tampermonkey from the Chrome Web Store or Edge Add-ons (the
[Tampermonkey site](https://www.tampermonkey.net/) links the right one for your browser). Chrome and Edge then
need one extra switch before any userscript can run:

1. Right-click the Tampermonkey icon in the toolbar (it may be under the jigsaw-piece icon) and choose
   **Manage extension**.
2. Turn on **Allow User Scripts**. If there is no such switch (older browsers), turn on **Developer mode**
   at the top right of the extensions page instead.

Tampermonkey's own help page has pictures: [Tampermonkey FAQ Q209](https://www.tampermonkey.net/faq.php?q=Q209).

**Mac**: Firefox, Chrome and Edge work exactly as above. **Safari** (untested): Tampermonkey costs money there,
so use the free [Userscripts](https://apps.apple.com/app/userscripts/id1463298887) app from the Mac App Store
instead. Open it once, then in Safari choose **Settings > Extensions**, tick **Userscripts** and allow it on
`badmintonengland.justgo.com`. To install the script in step 2, open the link, click the Userscripts icon in
Safari's toolbar and choose **Install**. If the script can't work in your browser, the panel says "network guard
not working" and stops before saving anything; use Firefox or Chrome instead.

Already use another userscript manager, such as Violentmonkey? That works too.

### 2. Install the script

Open the [latest `justgo-badminton-fill.user.js`](https://github.com/enerqi/justgo-badminton-fill/releases/latest/download/justgo-badminton-fill.user.js).
The manager recognises it and shows an install page with the script's name and the sites it runs on
(`badmintonengland.justgo.com` only). Click **Install** (or **Confirm installation**). New versions install
themselves later.

If the browser shows the script as text or downloads it instead, the manager isn't installed or (Chrome/Edge)
the switch in step 1 is off. You can also install by hand: in the manager's dashboard click **+** (new script),
delete everything in the editor, paste the whole file in, and save.

### 3. Check it works

Log in to JustGo and open your division's **Fixtures and Results** page. A blue **Fill results** button appears
at the bottom right. The button only shows while fixtures are listed, so not on other tabs. No button? Reload the page, and check the manager's icon shows the script as enabled.

## Use

1. On the Fixtures and Results page, click **Fill results**.
2. Open the fixture on the page (click its bar), or pick it in the panel: the panel follows the fixture you open.
   Only your team's _Pending_ home fixtures are listed: by convention the home team enters
   the result, and only a Pending fixture can be edited.
3. Check the **Discipline** (guessed from your team's name, then remembered):
   - **Open or mixed**: three pairs, 9 rubbers.
   - **Women's**: four players W1 to W4, 6 rubbers.
   - **3D**: men M1 and M2, women W1 and W2, 6 rubbers of two games to 25.

   Enter the players as numbered on the scoresheet. You never type who plays which rubber: each rubber's title on
   JustGo ("Pair 2 v Pair 3", "W1+W3 v W2+W4") says that. Use names exactly as JustGo has them ("Jonathan", not
   "Jon"). As you type, the box suggests players already confirmed on JustGo this season for that team (your
   team's and each opponent's, spelt as JustGo has them). Press **Learn names from finished fixtures** once to
   fill the suggestions from the season so far: it opens and closes each finished fixture to read its players, and
   saves nothing. After that, every Dry run or Fill adds the names it confirms.
4. Scores: one line per rubber, home score first, top to bottom as JustGo lists the rubbers. Separators can be
   anything: `18-21 21-16 21-18`, `18 21, 21 16, 21 18` and `18 21 21 16 21 18` are all the same. Leave the box
   empty to fill names only.
   - **Games to** is 21 (capped at 30). Choose 15 for BWF 3x15 matches (15 by two clear, capped at 21); it is
     remembered per division.
   - 3D has no setting: two games per rubber, first to 25 with no setting, and a rubber may be 1-1.
5. Press the buttons in this order:
   - **Check**: checks what you typed (names filled in, scores possible). Touches nothing on JustGo.
   - **Dry run**: also looks up every name on JustGo and opens each player popup, then cancels. Saves nothing.
   - **Fill**: does it for real. Each rubber is saved as it goes, as when you press DONE or OK yourself.
6. Look over the fixture on the page, then click Submit yourself.

The log at the bottom of the panel says what happened to each rubber. If it says **STOPPED**, it tells you why;
fix that (usually a name spelt differently on JustGo) and press Fill again. Rubbers already done are skipped.

### Correcting a mistake

Put players in the wrong slot or mixed up two rubbers' scores? Fix the form, tick **Overwrite** and press Dry
run: the log says what would be replaced. Then press Fill. Overwrite unticks itself after each run, so it is never
left on by accident. All this only works before you Submit (see below).

## What it will never do

**It never submits.** Submitting takes two clicks on JustGo: **Submit for awaiting result** moves the fixture
from _Pending_ to _Awaiting Result_, and the next submit moves it to _Awaiting opposition verification_, after
which it is no longer yours to edit: the opposition checks it. The script only works on Pending fixtures, leaves
both submits (and every other change of status) to you, and blocks any attempt to make one while it works.

- It works only inside the fixture you picked, and only while it is Pending. It clicks that fixture's expand
  arrow, the player lookup and SCORES buttons, and in the popups the search box, checkboxes, DONE, CANCEL, OK
  and the close x.
- A name must match exactly one JustGo member, checked against JustGo's own search answer. If there is no match
  or more than one, it stops and shows the similar names it found.
- A rubber that already has the right names or scores is skipped. One with different names or scores stops the
  run, unless Overwrite is ticked.
- Before pressing DONE in a player popup it checks the popup holds exactly the two players wanted (JustGo would
  accept more).
- While it works, a network guard watches everything the page sends. Only player searches, fixture reloads, and
  the save that follows the script's own DONE or OK click (of this fixture, keeping it Pending) get through. Any
  other change sent to JustGo is refused and stops the run; data sent to other sites (analytics) is dropped. The
  guard is removed when the run ends, so your own Submit works.
- Every save and every refused request is recorded in the browser console and kept in the browser's storage
  (`justgo-fill:v1:audit:last`) until the next run.
- If it stops with a popup open, it closes the popup without saving.

Unofficial: not made or supported by JustGo or Badminton England. If JustGo changes its pages, the script stops
rather than guessing.

## Develop

Needs [Bun](https://bun.sh) and [just](https://just.systems).

```
just install   # dev dependencies
just qa        # Biome lint + format check, type-check, tests, build dist/justgo-badminton-fill.user.js
```

`src/domain.ts` is the whole domain model (types first) and every decision as a pure function: score
parsing, header matching, name lookup, what to do with a field, the network guard's allow rule. It is
tested by example (`test/domain.test.ts`) and by property (`test/domain.property.test.ts`, fast-check).
The rest is the shell that touches the page: `filler.ts` clicks and waits, `guard.ts` intercepts requests,
`panel.ts` is the form.

To install a local build, run `just serve` and open http://127.0.0.1:8123/justgo-badminton-fill.user.js in the
browser: the userscript manager offers to install it (a `file://` link usually doesn't work, as managers aren't
allowed to read local files by default). Rerun `just serve` and open the link again after a change. Page selectors are in
`src/dom.ts`. To release, bump `version` in `package.json`, then tag `v<version>` and push the tag; the
workflow builds and attaches the script to a GitHub release.
