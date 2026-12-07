<!--
SPDX-FileCopyrightText: 2024-2026 Pagefault Games

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

<div align="center"><picture><img src="https://github.com/pagefaultgames/pokerogue-assets/blob/beta/images/logo.png?raw=true" width="300" alt="PokéRogue"></picture>

[![Discord Static Badge](https://img.shields.io/badge/Community_Discord-blurple?style=flat&logo=discord&logoSize=auto&labelColor=white&color=5865F2)](https://discord.gg/pokerogue)
[![Test Coverage Endpoint Badge](https://img.shields.io/endpoint?url=https://gist.githubusercontent.com/Bertie690/9cdfc49361824d1d5a57b7e8b38855d8/raw/coverage-badge.json)](https://github.com/pagefaultgames/pokerogue/actions/workflows/tests.yml) \
[![Docs Coverage Static Badge](https://pagefaultgames.github.io/pokerogue/beta/coverage.svg)](https://pagefaultgames.github.io/pokerogue/beta)
[![Biome Linting Static Badge](https://img.shields.io/badge/Linted_with-Biome-60a5fa?style=flat&logo=biome)](https://biomejs.dev)
[![GNU AGPLv3 License Static Badge](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)
</div>

PokéRogue is a browser based Pokémon fangame heavily inspired by the roguelite genre. Battle endlessly while gathering stacking items, exploring many different biomes, fighting trainers, bosses, and more!

# PokéRogue in the terminal / 포켓로그 터미널판

This fork adds an unofficial client that plays PokéRogue as text in a terminal, with no images.
이 fork에는 PokéRogue를 그림 없이 터미널 글자로 플레이하는 비공식 클라이언트가 들어 있습니다.

## Play from a release / 릴리즈로 바로 실행

1. Install [Node.js](https://nodejs.org) 24.15 or newer (LTS).
   [Node.js](https://nodejs.org) 24.15 이상(LTS)을 설치합니다.
2. Download the latest `pokerogue-term-<version>.zip` from [Releases](https://github.com/SummerRiversound/pokerogue/releases) and unzip it.
   [릴리즈](https://github.com/SummerRiversound/pokerogue/releases)에서 최신 `pokerogue-term-<버전>.zip`을 받아 압축을 풉니다.
3. In a terminal, go to the unzipped folder and run:
   터미널에서 압축을 푼 폴더로 이동한 뒤 실행합니다.

   ```bash
   sh start.sh
   ```

The game follows the terminal's language; `POKEROGUE_TERM_LANG=ko sh start.sh` or `POKEROGUE_TERM_LANG=en sh start.sh` chooses it. The keys are listed in `README.txt` inside the zip.
터미널 언어를 따라 한국어나 영어로 나옵니다. `POKEROGUE_TERM_LANG=ko sh start.sh`처럼 직접 정할 수도 있습니다. 키 설명은 압축 안의 `README.txt`에 있습니다.

The zip holds no game text or data. The first run downloads them once from PokéRogue's official repositories ([pokerogue-locales](https://github.com/pagefaultgames/pokerogue-locales), [pokerogue-assets](https://github.com/pagefaultgames/pokerogue-assets)), so it needs an internet connection.
압축 파일에는 게임의 글과 데이터가 들어 있지 않습니다. 처음 실행할 때 PokéRogue 공식 저장소([pokerogue-locales](https://github.com/pagefaultgames/pokerogue-locales), [pokerogue-assets](https://github.com/pagefaultgames/pokerogue-assets))에서 한 번 받으므로, 처음에는 인터넷 연결이 필요합니다.

## Run from source / 소스에서 실행

On the `feat/screen-text-prototype` branch, after the setup in [scripts/terminal/README.md](./scripts/terminal/README.md):
`feat/screen-text-prototype` 브랜치에서 [scripts/terminal/README.md](./scripts/terminal/README.md)의 준비를 마친 뒤 실행합니다.

```bash
npm run term
```

That README also covers the keys, the three looks, settings and how a release is made.
그 README에 키, 화면 모양 세 가지, 설정, 릴리즈 만드는 법이 있습니다.

# Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md), this includes instructions on how to set up the game locally.

# 📝 Credits

> If this project contains assets you have produced and you do not see your name, **please** reach out, either [here on GitHub](https://github.com/pagefaultgames/pokerogue/issues/new) or via [Discord](https://discord.gg/pokerogue).

Thank you to all the wonderful people that have contributed to the PokéRogue project! You can find the credits [here](./CREDITS.md).

# Licensing

This repository seeks to be [REUSE compliant](https://reuse.software/): copyright and/or licensing information for each file is stored
either in the file itself or in an associated `REUSE.toml` file.

The full licensing information for each file can be found by utilizing [REUSE's tooling](https://github.com/fsfe/reuse-tool), such as via `reuse spdx`. \
An abbreviated summary of said information is as follows:
- All source code belonging to the project, unless otherwise noted, is licensed under [AGPL-v3.0-only](LICENSES/AGPL-3.0-only.txt).
- All forms of documentation (both Markdown files[^1] and any comments explicitly documenting source code) are licensed under [CC-BY-NC-SA-4.0](LICENSES/CC-BY-NC-SA-4.0.txt).
- Auto-generated files produced by external tools or files of insignificant originality are not copyrighted and are licensed under [CC0-1.0](LICENSES/CC0-1.0.txt).
- To the extent that the assets we provide are [licensable and applicable](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.en#ref-exception-or-limitation), they are licensed under [CC-BY-NC-SA-4.0](LICENSES/CC-BY-NC-SA-4.0.txt) unless otherwise noted.
  Exceptions can be found in associated `REUSE.toml` files.
  - ⚠️ Files in `assets/` that are not explicitly licensed via `REUSE.toml` files should be considered to have _no_ licensing / copyright information.

[^1]: Including this README
