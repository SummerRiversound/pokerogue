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

| Key | Does |
|---|---|
| Arrow keys / WASD | Move the cursor |
| Enter / Z / Space | Select |
| Esc / X / Backspace | Go back |
| `/` | Search the list on screen; type part of a name and press Enter (again for the next match) |
| Q / Ctrl+C | Quit |

The letter keys also work with a Korean input method on.

## Settings

| Variable | Default | Does |
|---|---|---|
| `POKEROGUE_TERM_LANG` | the language in `LANG`, else English | Game language, as a game language code such as `ko` or `en` |
| `POKEROGUE_TERM_SAVE` | `~/.pokerogue-term/local-storage.json` | Where settings and saves are kept |
| `POKEROGUE_TERM_INPUT` | none | Play from a file of steps instead of the keyboard (see below) |

Errors are written to `~/.pokerogue-term/errors.log`.

An input file has one step per line: a key (`enter`, `back`, `up`, `down`, `left`, `right`, or text to type), `wait <text>` to wait until the screen shows the text, or `<key> until <text>` to keep pressing the key until it does.

## How it works

- `browser-env.ts` recreates the browser the game expects in Node: jsdom for the page, files served from `locales/` and `assets/` for its downloads, and a file for its browser storage.
- `play.ts` boots the game with the test suite's stand-ins for Phaser's renderer (`test/framework/game-wrapper.ts` and `test/mocks/`), then draws `UI#getScreenText` and turns keys into game buttons.
- Screens that do not describe themselves yet fall back to every text they show, in reading order.

Move animations are turned off, since they are never seen.
