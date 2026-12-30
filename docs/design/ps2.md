# The PS2 look

The app's look since 29 Dec 2026, replacing Floodlight (graphite tiles). Alex asked for "sick ps2 2000s style", liked two of four directions (a dark menu of light with a start-up, and floating objects for each sport: "the dumbbell on the lift page is class"), and had them combined in a clickable mockup he went through screen by screen before it was built here. The mockup was a prototype outside the repo; the pictures beside this file, in `docs/design/ps2/`, are the screens as built, at 390 px wide on sample data, and they're what a changed screen is compared with.

| Screen       | Picture        |
| ------------ | -------------- |
| Today        | `today.png`    |
| Run          | `run.png`      |
| Football     | `football.png` |
| Lift         | `lift.png`     |
| Body         | `body.png`     |
| Match report | `match.png`    |
| Player       | `player.png`   |

Everything drawn is the app's own: no console's logo, sounds, fonts or menus are copied.

## What he asked for, in his words

- "the dark theme of the menu is awesome"; "especially the startup"; "the floating icons for each sport".
- "remember that its for the phone so it shouldnt feel cramped"; "it shouldnt be halfassed, should look crisp".
- "i dont like the glassy look of the navbar", and then of everything like it: "that glassy look we had on the tab, i dont like it so change it everywher it has it, for example that 11s/7s switch on football tab, and the rate button, find another way to show those".
- "in general i think those boxed panes look tacky".
- "im not sure about leaning sooo much into the aethetic using the controller buttons, we're on a phone?" So no controller glyphs, no button prompts.
- "a lot fo the charm of the ps2 came from the animations, so those have to be smooth and neat".
- The tab bar: "i dont like the icons with just light", so it's drawn icons over their names.
- The player: "something like this would also be super cool, with a little walk animation of a jagged edge player model that you could clikc to customise, with some presets and change colours of clothes etc", "a bit more detailed than that, think late ps2 era".
- Ruled out along the way: a magazine-ad direction, a spinning disc, a browser of memory-card boxes with its own nav bar, a card for the player, a big green oval behind the match sheet's points, a lilac disc for a play button.

## The idea

Light on the dark. The page is near black with a slow fog in the tab's colour behind it, and nothing sits on a tile, a card or a pane: no boxes at all. What's there is light (lines, orbs, glass rods and cubes), type, and a turning object for each kind of session. Each tab opens on a ring of light; under it, sections of rows split by hairlines that fade out at both ends.

## Colour

Colours are RGB triplets on `:root` in `src/styles/index.css`, used by the classes there (`rgb(var(--fg-3))`, `rgb(var(--line) / 0.14)`). Never a hex colour in a component. A canvas can't read the stylesheet, so what's drawn on one takes the glass, the lights and the colours of what's written from `src/components/light/engine.ts` (`GLASS`, `ORB_RGB`, `INK`).

| Token   | RGB         | For                                             |
| ------- | ----------- | ----------------------------------------------- |
| `ink-0` | 2 2 7       | The page                                        |
| `ink-1` | 12 9 32     | What a sheet is made of, under its cloud        |
| `fg`    | 244 246 255 | Text                                            |
| `fg-2`  | 196 201 224 | Reading text                                    |
| `fg-3`  | 151 157 186 | Labels, units, the quiet line under a name      |
| `fg-4`  | 118 124 155 | An idle tab                                     |
| `line`  | 196 208 255 | Hairlines, at about a seventh                   |
| `gold`  | 255 233 143 | A match rating, everywhere one is shown         |
| `new`   | 255 224 102 | Anything new: a best, the one reading to see    |
| `good`  | 132 240 180 | Better, a win, a gain                           |
| `bad`   | 255 147 174 | Worse, a defeat, and what throws something away |

Each tab has its light and a paler one for small words on the dark:

| Tab      | Light (`--c`) | Paler (`--c2`) |
| -------- | ------------- | -------------- |
| Today    | `#7fa8ff`     | `#a9c4ff`      |
| Run      | `#5fe3f0`     | `#9aedf6`      |
| Football | `#66e89a`     | `#a4f3c2`      |
| Lift     | `#b79bff`     | `#d2c2ff`      |
| Body     | `#ff8fb6`     | `#ffbdd3`      |

A screen, a sheet or a bar says whose it is with `.h-run` and so on, and everything inside reads `--c`, `--c2` and the glow `--rgb` from that, so a component never names a tab. Heart-rate zones are `z1` to `z5` (blue, cyan, green, yellow, rose). There's no orange anywhere: Alex doesn't like it.

## Type

One face, M PLUS 1 (the variable Fontsource build, Latin files only), at 17 px for reading. Nothing is set under 13 px. A screen's name is 34 px bold under a 14 px line in the tab's paler colour; the big reading under a ring is 40 px, a rating or a finish time 58 px (`xl`). Numbers that tick use tabular figures. Sentence case throughout.

## The frame

- **Fog.** Five pictures of fog, one in each tab's colour, are made once at start-up (`components/light/fog.ts`) and sit fixed behind everything; the one for the screen you're on fades in. A screen names its colour with `hue` on `Screen`.
- **Margins.** 24 px at the sides (`--gut`), content from 58 px down, and at least 32 px under the status bar, which the page fades to the dark under.
- **A tab's screen** opens on a line in its colour over its name, with its glyphs to the right (the gear on Today, a + where there's something to log).
- **A pushed screen** slides in from the right and back out to it. Back and its glyphs stay at the top over a fade; the tab bar slides away. It opens on what it is, with its object turning beside its name.
- **The tab bar** is no bar: five thin drawn icons over their names on the dark, the one you're on lit in its tab's colour with a soft light behind it that slides to the next. Above it the page fades out.
- **Sheets** rise from the foot on a violet cloud with 26 px top corners, the same cloud whatever tab they belong to; only their lit words take the tab's colour. Behind them the page dims. The logger is a sheet the height of the screen, and minimised it's a line above the tabs.
- **A word from the app** (saved, taken out, with Undo where there's a way back) shows for a moment over the foot, on a band of dark from edge to edge so the rows behind it go out evenly.
- **The start-up** plays once a day when the app opens, in under two seconds, with no sound; a tap skips it, and it doesn't play at all with reduced motion.

## Things you press

Nothing you press sits in a box, a pill or on glass.

- **A glyph** on its own (`IconBtn`, `.ib`): Back, the gear, a +. Lit in the tab's colour when it's the screen's own (the + to log, play and pause).
- **The one thing a screen is for** is its word, lit and breathing (`Lit`, `.go`): Start workout, Save, Rate. One a screen.
- **Anything else** is a word, with a small glyph where it helps (`Press`, `.press`): Sync now, All runs, Older weeks.
- **A pick of a few** is bare words with a light under the one picked, which slides to the next (`Segmented`, `.seg`).
- **A switch** is a light on a line: lit and to the right when on (`Toggle`, `.sw`).
- **Something you type** sits on a hairline that lights while you type (`.fld`); a number you step has − and + either side of it (`Stepper`).
- **Something you mostly won't do** is a quiet word, rose when it throws something away (`Quiet`).
- **A row you can press** ends in a chevron.

## Rows and sections

A section is a small name in the tab's colour, something quiet to its right, then what it holds (`Section`). Lists are rows (`Row`, `Rows`): something leading it (a turning object, a glyph), what it is over a quieter line, and its number to the right over its own quieter line. A caption (`Cap`) is one big reading under what it is, with something smaller to its right: it sits under every ring, and wherever a number leads a section. Numbers side by side each sit over what they are (`Nums`). A word beside something is a `Tag`: new in yellow, quiet in grey, the tab's colour, or bad.

An empty thing is hidden; an empty state is its title in grey (`.none`), with the lit word that makes one where there is one.

## Rings

Each tab opens on a ring, drawn on canvas every frame while it's on screen (`components/light/rings.ts`, `Ring.tsx`), every one but Today's round a live turning object:

- **Today:** the week, a light for each day, as big as its load and coloured by what it was, with a seconds hand of light going round inside. A tap on a day picks it.
- **Run:** a clock of twelve glass rods, a week each, lit as far as the week's distance, with the day each week began round the outside (a month's name where one starts) and the usual week as a dotted circle. A tap on a rod picks its week. The shoe turns in the middle.
- **Football:** the season as a stadium of pillars round the ball, a game each, as tall as its rating and coloured by its result; a game still to rate is white and pulses. The ring turns under a finger and carries on when flung, and the game at the front is the one picked. A long season shows the sixteen nearest the front, all the way round.
- **Lift:** the next workout's sets as glass cubes going round its object, a group a lift.
- **Body:** last night on a clock face, each kind of sleep an arc as long as its hours and as thick as it was deep, round a heart.

## Objects

Fourteen objects, ray-marched in one shader (`components/light/shader.ts`): ball, dumbbell, shoe, wheel, heart, drop, cone, kettlebell, plate, rings, bottle, stopwatch, track and medal. A ring's object and a pushed screen's are drawn live (`Obj`), one WebGL canvas shared between them. Beside a row it's a strip of frames stepped through in CSS (`Sprite`, `src/assets/sprites/`, made by `npm run sprites`), each row starting at its own place in the turn, so a list of twenty costs nothing.

What a session's object is says something (`src/lib/objects.ts`): a run is a shoe, a tempo run a stopwatch, intervals the track, a long run a bottle, a race a medal; a game is the ball and training a cone; a ride is a wheel and a swim a drop. Each lifting workout has its own of four (dumbbell, kettlebell, plate, rings), given when it's made and kept, so the Lift tab and its sessions aren't one object twenty times over.

## Charts

Light on the dark, with no grids and no axes; a label only where it's needed, at 13 px.

- **A line** is a line of light: thin and bright over a wide faint glow, in the tab's colour, ending in an orb at the latest reading (`TrendChart`, `StreamChart`, `GapChart`, `Sparkline`). Heart rate is coloured by zone as it goes.
- **Bars** are glass rods standing on the dark, the one that matters lit brighter with its value over it (`Bars`). A run's splits each have their pace over them (`SplitBars`). About ten fit across the phone; a longer run's row slides under a thumb, fading out in the gutters as the workouts to pick from do. It opens on the fastest km, running along to it from the first as it comes on screen.
- **Shares of a whole** are a line of light cut into its parts (`Tube`, `ZoneBar`).
- **A set** is a cube of glass (`components/ui/Cube.tsx`): glass until it's done, lit once it is, yellow for a best. Side by side they're a lift's sets, and as columns as tall as their weight they show a pyramid stepping down or a ramp stepping up.
- **A route** is a line of light coloured by zone, a ring where it started and an orb where it finished (`RouteArt`); every run on one map is each route faint, adding up where they share a street, with a light where most start (`RunMapDrawing`, and the full-screen map).
- **The pitch** is its lines in pale green with nothing filled, and where he was as heat from green through lime to gold (`PitchHeatmap`).
- A chart draws itself in once, the first time it's on screen: canvas ones through `Drawn`, SVG ones with a sweep (`useChart`).

## The player

The Football tab's player is a figure, not a card: a low-polygon footballer in the late PS2 manner, unsmoothed, drawn by a small rasteriser of its own (`components/light/figure.ts`). On his page he walks on the spot on a disc of light and turns with a finger, beside his overall in gold, his position and the season's numbers; under him the six stats are rods of glass lit as far as their numbers, then his last eight ratings. A tap on him goes to his look: four kits to step through, and his hair, skin, shirt, trim, shorts, socks and boots each picked by its name beside him, saved with the profile. He's nobody's likeness and wears no club's kit or badge.

## Motion

Springs come from `motion/react` where something is dragged or thrown; everything else is CSS on one curve (`--ease`). A tab's screen rises into place, a pushed one slides, a sheet rises, a number that changes pops, the lit word breathes, objects turn. `prefers-reduced-motion` stops the start-up, the rings' drift and the charts' draw-in.

## The icon

The mark is the one the app has always had, a pitch seen from above as a single line that doesn't close with the ball where it opens, redrawn in light: the line is a tube of white-blue light, the halfway line and centre circle are faint inside it, and the ball is green light (`scripts/mark.js`, `npm run icons`). Small sizes get a thicker tube and lose the centre circle.

## What went with Floodlight

Tiles and hero tiles, pills, chips and round buttons, the floating tab bar pill, Bricolage Grotesque and Manrope, the muted tints, sage for anything new (it's yellow now), lucide icons (every glyph is drawn in `components/icons/Glyph.tsx`), and the black player card with its metal edges.
