---
name: check-screens
description: Screenshot every Overreach screen at 390 × 844, in sample mode and in live mode on the fake Garmin, and review the shots against the design rules in CLAUDE.md and the pictures of the PS2 look in docs/design/ps2/. Use after any change to a screen, a component or the styles, or when asked how the app looks.
---

# Check the screens

The design rules say every UI change gets looked at on a phone-sized screen in both modes. This does it in one go.

1. Run `npm run screens` (every screen, every mode, a few minutes). One screen: `npm run screens -- settings`. One mode: `--sample`, `--live` or `--blank`. `--race` switches on "Training for a race" (a marathon two weeks out, goal 3:30) so the Run tab's countdown shows. `--bar` takes the first screenful only and leaves the tab bar in, which is how the pictures in `docs/design/ps2/` were taken. `--webkit` renders in Safari's engine, which is what the home-screen app runs on, into `screens/<mode>-webkit`. `--phone` takes a screenful as Alex's iPhone 16 Pro shows it (402 × 874, with the status bar, the frost iOS puts under it and the home indicator) into `screens/<mode>-phone`; use it with `--webkit` after touching anything at the top or foot of the screen. It can't show the iOS layout bug in the Gotchas, which only happens on the phone. If a browser is missing, run `npx playwright install chromium` (or `webkit`) first.
2. Open the PNGs it lists (`screens/<mode>/<screen>.png`) with the Read tool. They're full-page captures with the tab bar hidden, scrolled through first so every chart has drawn. The `lift-…` ones walk through a workout: the logger a few sets in, finishing it, and the session it saved. `log-sheet`, `weigh-in` and `exercise-sheet` are sheets, `reveal` is the rating counting up after a match is logged, and `boot` is the start-up part way through.
3. For Today, Run, Football, Lift, Body, the match report and the player, put the `--bar` shot next to its picture (`docs/design/ps2/<screen>.png`) and look for differences in spacing, size, weight and colour. A ring or a turning object is caught wherever it was in its turn, so it won't match to the pixel. With `--webkit` a list is now and then caught without the objects beside its rows: that's the shot, not the app (filmed, they're always there), so take it again.
4. Check them against the design rules in CLAUDE.md and `docs/design/ps2.md`, especially the ones that slip most often:
   - nothing on a tile, a card, a pane or glass, and nothing you press in a box or a pill: a glyph, a word, or the one lit word a screen is for
   - light on the dark only: no filled surfaces, no borders round things, hairlines that fade at both ends
   - one face (M PLUS 1), nothing under 13 px, sentence case
   - colour only from the tokens: the tab's light on its own screens, yellow for anything new, gold for a match rating, good and bad for better or worse, and no orange
   - one ring a tab and one lit word a screen
   - no generated copy (headlines, summaries, quips), nothing that explains its method, nothing empty on show (no dashes, zeros or blank boxes)
   - text that wraps awkwardly, gets cut off or runs into its neighbour at 390 px
   - on `--phone` shots: nothing in the frosted band under the status bar (it comes out blurred), and the tab bar's names clear of the home indicator
5. Say what's off and in which file, fix it, then run the same screen again.

Live mode on the fake has no logged matches or workouts, so it has no match report, and Lift shows what a first visit looks like; sample mode has both. A screenshot can't show motion: for a ring's drag, a sheet rising, a screen sliding or the start-up, open the app (`npm run dev`, Demo on in Settings).
