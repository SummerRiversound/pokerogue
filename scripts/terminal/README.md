# PokéRogue in the terminal

A text-only client that plays PokéRogue in a terminal, with no images and no browser.
It is built on `UI#getScreenText`, which describes what each screen shows as plain text (the message, the options and the cursor). The same text could serve screen readers.

## Play

You need Node 24 and this repository's dependencies, plus the locale files and the game's JSON data:

```bash
npm install
git submodule update --init --depth 1 locales
```

Only the JSON files are needed from the assets repository, not the images:

```bash
git clone --depth 1 --filter=blob:none --no-checkout -b beta https://github.com/pagefaultgames/pokerogue-assets.git assets
git -C assets sparse-checkout set --no-cone '/*.json' '/battle-anims/tackle.json' '/images/pokemon/variant/_*.json'
git -C assets checkout beta
```

Then start the game:

```bash
npm run term
```

It plays from a bundle in `dist/terminal/`, which starts in about 2 seconds. The bundle is rebuilt (about 5 seconds) whenever it is missing or older than the code it is built from. `npm run term:dev` runs the TypeScript sources directly instead, with no bundle, and takes about 10 seconds to start.

| Key                    | Does                                                                                                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Arrows (W / A / S / D) | Move the cursor, exactly as the game's arrows do                                                                                                                                                                                                 |
| Mouse click            | Move the cursor to the clicked option; click the highlighted option again to select it; click anywhere to continue a message                                                                                                                     |
| M                      | Open or close the game menu (save, settings) where the game does: the title, the command menu, the reward screen                                                                                                                                 |
| R / F / G / E / N / V  | The game's own keys for shiny, form, gender, ability, nature and Tera (starter screen, Pokédex, run info); F and R also go to the previous and next tab on the settings and challenge screens                                                    |
| C                      | The game's stats key (C or Shift, held in the game): press once to show what it shows (a TM's compatible Pokémon on the reward screen), again or leaving the screen to hide it; on the starter screen and Pokédex each press goes to the filters |
| Space / Z / Enter      | Select, or continue a message                                                                                                                                                                                                                    |
| Enter (starter screen) | Start the run with the chosen party, as in the game                                                                                                                                                                                              |
| Esc / X / Backspace    | Go back (on the starter screen, drop the last party member)                                                                                                                                                                                      |
| `/`                    | Search the cursor's group (the starter grid, say); type part of a name and press Enter                                                                                                                                                           |
| T                      | Switch to the next look                                                                                                                                                                                                                          |
| Q / Ctrl+C             | Quit                                                                                                                                                                                                                                             |

The letter keys also work with a Korean input method on.

## Looks

The first time you play, you pick one of three looks, with a sample screen for each; T switches between them later, and the choice is remembered in `~/.pokerogue-term/config.json`.

| Look      | Feels like   | What it does                                                                                                                                                                            |
| --------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `panels`  | lazygit, k9s | Bordered sections for the battle, the log and the choices; from 120 columns the log sits beside the battle                                                                              |
| `minimal` | Charm's gum  | No borders; only colour, weight and dimming                                                                                                                                             |
| `classic` | the game     | The field on top (foes above your side), double-line boxes for the message and the options; from 120 columns a small menu sits right of the message box, as the game's command box does |

All three share the same emphasis: HP bars turn green, yellow and red at the game's own thresholds (above half, above a quarter, below), the chosen row has a blue background, older messages are dimmed, and the top line shows the biome (the game shows it only as the battle background), the wave and the money at its right end. A menu of a few short choices (the command menu, the moves) is only as wide as its choices; grids among other rows (the shop over the rewards) share one width, as wide as the longest choice needs, so their columns line up as the game lines them up. From 120 columns what a screen shows besides its options (a move's or reward's description, the summary page) sits to their right, as the game's info panels sit beside its menus. The key help names only the keys that do something on the screen: `/` appears where the cursor's group has ten or more options. Keys that do not fit on one line go on to the next, each with its word. Colours stay within the 16 standard terminal colours so any terminal theme shows them. Korean and other wide characters count as two columns, so borders line up.

## Settings

| Variable                 | Default                                | Does                                                          |
| ------------------------ | -------------------------------------- | ------------------------------------------------------------- |
| `POKEROGUE_TERM_LANG`    | the language in `LANG`, else English   | Game language, as a game language code such as `ko` or `en`   |
| `POKEROGUE_TERM_LOOK`    | the look picked before                 | `panels`, `minimal` or `classic`, for this run only           |
| `POKEROGUE_TERM_SAVE`    | `~/.pokerogue-term/local-storage.json` | Where settings and saves are kept                             |
| `POKEROGUE_TERM_INPUT`   | none                                   | Play from a file of steps instead of the keyboard (see below) |
| `POKEROGUE_TERM_COLUMNS` | 80                                     | How wide output written to a file is drawn (at most 160)      |
| `POKEROGUE_TERM_ANSI`    | off                                    | `1` keeps the colours in output written to a file             |

Errors are written to `~/.pokerogue-term/errors.log`. Output that is not a terminal (written to a file) is plain text without colour: every frame that differs from the one before, after a `---------- 12.34s` line giving the seconds since the client started, so a run's pacing can be read back.

An input file has one step per line: a key (`enter`, `back`, `up`, `down`, `left`, `right`, or text to type), `wait <text>` to wait until the screen shows the text, `<key> until <text>` to keep pressing the key until it does, or `click <text>` to click the first option whose text contains it.

## How it works

- `browser-env.ts` recreates the browser the game expects in Node: jsdom for the page, files served from `locales/` and `assets/` for its downloads, and a file for its browser storage.
- `play.ts` boots the game with the test suite's stand-ins for Phaser's renderer (`test/framework/game-wrapper.ts` and `test/mocks/`), then draws `UI#getScreenText` and turns keys into game buttons.
- The game runs at its own pace, as in the browser: its timers wait their real delay and its tweens (`timed-tweens.ts`) their delay and duration, both scaled by the game speed setting. The test suite's stand-ins finish both at once instead. Messages type out in the message box as the game types them (`ScreenText.typed`), and ▼ appears once one is complete; a key pressed while it types does what it does in the game (nothing). The box's message joins the log once a newer one replaces it. A name over the message (a tutorial's 튜토리얼, a trainer, the highlighted reward) is drawn as a name plate, as the game's name box shows it; tutorials and dialogue never enter the log, and while a tutorial runs everything but its message is dimmed, as under the game's overlay.
- Every screen is drawn in the game's own layout, so an arrow visibly moves the cursor where the game moves it. A screen says how its options sit (`ScreenText.groups`): grids and lists top to bottom, a group drawn beside the one before it (the starter screen's Random / party / Start column right of the grid), empty options as gaps that keep a cell level with the row its arrows lead to, and the rows a scrolling list shows. Screens laid out this way: starter select and its filter bar, the command menu (with Terastallize), moves, targets, party and summary, rewards and shop, mystery encounters, option lists, settings, challenges, save slots, egg gacha, egg list and hatch summary, the Pokédex and its pages, achievements, game stats, run history and run info. Other screens fall back to every visible text in reading order.
- The battle field shows what the game's info boxes, modifier bars and arena flyout show (`field.ts`): each Pokémon's gender, its marks (★ shiny, ⇄ fusion, ◓ a foe you have caught before, its Tera type once Terastallized), types, status, stat stages that are not 0 and held items, your Pokémon's HP numbers and EXP (a foe shows only its bar, split into segments for a boss), the foe's moves seen so far with their PP (the game's stats key flyout), each side's items that belong to no one Pokémon, and the weather, terrain and each side's effects with their turns. What a screen shows besides its options (the highlighted move's type, category, power, accuracy and description; a summary page, its icons named; a reward's or encounter's text) is drawn under them, wrapped rather than cut. The game draws a move's category as an icon with no localized name, so its English name stands in.
- Outside battle the same area holds each screen's info panel: the highlighted starter's (types, growth rate, candies, ability, passive, nature, moves, egg moves, IVs while shown) and the party's cost; the Pokédex's highlighted species and a species page's panel with its open info box (base stats, a move, an ability); a hatched Pokémon's, in the hatch scene and its summary; a save slot's party and items; the legendary egg machine's time left; and the title's login, players online, splash and version. A small menu opened over a screen (the starter's own menu, a yes/no) keeps that screen's panel under it, as the game leaves it in view.
- The reward screen's description of the highlighted item stays in the message box and never enters the log. While the game is on a screen that describes nothing, the battle message box is shown. A page that covers the whole screen in the game (the party, a summary, the hatch summary) hides the field, the log and the wave and money on the top line, as the page covers them.
- The cursor drawn is always the game's own: arrows go straight to the game. A mouse click and `/` search move it by pressing the game's arrows.
- Screens that do not describe themselves yet fall back to every text they show, in reading order.
- `loading.ts` draws the loading screen from the very first moment, before the game's files load.
- `start.mjs` rebuilds the bundle when needed and runs it. The bundle (`vite build --ssr` with `vite.config.ts` here) takes every dependency in except jsdom, so Node never has to load the CommonJS ones itself.

Move animations are turned off, since they are never seen.

## Release

`npm run term:package -- <version>` builds `dist/release/pokerogue-term-<version>.zip`, which runs with Node alone: the bundle in `game/`, jsdom in `node_modules/`, `start.sh` / `start.cmd` and a `README.txt` for players (both in `release/` here). The zip ships none of the game's text or data. `game/data-source.json` names the official repositories and the commits of the checked-out `locales` and `assets` (both must be clean), and the client downloads each file from there on first use into `~/.pokerogue-term/data/` (`game-files.ts`); only the data files a checkout has are downloaded. Upload the zip to a GitHub release on the fork:

```bash
gh release create v<version> --repo SummerRiversound/pokerogue --target <full commit sha> --title "…" --notes-file <notes> dist/release/pokerogue-term-<version>.zip
```
