포켓로그 터미널판 (PokéRogue in the terminal)
==============================================

PokéRogue를 그림 없이 터미널 글자로 플레이하는 비공식 클라이언트입니다.
An unofficial client that plays PokéRogue as text in a terminal.

준비 / Requirements
-------------------
Node.js 24.15 이상 (LTS) / Node.js 24.15 or newer (LTS): https://nodejs.org

실행 / Run
----------
macOS, Linux:  터미널에서 이 폴더로 이동한 뒤 / in a terminal, from this folder:
    sh start.sh
Windows:       start.cmd 를 실행 / run start.cmd (Windows Terminal 권장 / recommended)

한국어는 터미널 언어가 한국어면 자동으로 나옵니다. 직접 정하려면:
The game language follows the terminal's; to choose it:
    POKEROGUE_TERM_LANG=ko sh start.sh

창을 120칸 이상으로 넓히면 전투와 기록이 나란히 보입니다.
A window 120 columns or wider shows the battle and the log side by side.

키 / Keys
---------
화살표, W A S D   이동 / move
Space            선택, 메시지 넘기기 / select, continue
Enter            스타터 화면에서 시작 / start the run on the starter screen
Esc              뒤로 / back
M                게임 메뉴 (저장, 설정) / game menu (save, settings)
F, R             탭 넘기기 (챌린지, 설정) / switch tabs (challenges, settings)
R F G E N V      게임 버튼 (이로치, 폼, 성별, 특성, 성격, 테라) / the game's buttons
/                이름 검색 / search by name
T                화면 모양 바꾸기 / switch the look
Q                끝내기 / quit
마우스 / Mouse    클릭하면 이동, 다시 클릭하면 선택 / click to move, click again to select

게임 데이터 / Game data
----------------------
이 압축 파일에는 게임의 글(포켓몬 이름 등)과 데이터가 들어 있지 않습니다.
처음 실행할 때 PokéRogue 공식 저장소(pagefaultgames/pokerogue-locales, pokerogue-assets)에서
한 번 받아 ~/.pokerogue-term/data/ 에 저장하므로, 처음에는 인터넷 연결이 필요합니다.
This zip holds none of the game's text (Pokémon names and so on) or data. The first run downloads them once
from PokéRogue's official repositories (pagefaultgames/pokerogue-locales, pokerogue-assets) into
~/.pokerogue-term/data/, so it needs an internet connection.

세이브와 설정 / Saves and settings
---------------------------------
~/.pokerogue-term/ 에 저장됩니다 (오류 기록은 errors.log).
Kept in ~/.pokerogue-term/ (errors go to errors.log).

소스 / Source
-------------
https://github.com/SummerRiversound/pokerogue/tree/feat/screen-text-prototype
PokéRogue (https://github.com/pagefaultgames/pokerogue) 를 바탕으로 하며 AGPL-3.0 을 따릅니다 (LICENSE).
Based on PokéRogue and licensed under the AGPL-3.0 (see LICENSE).

포켓로그는 비영리 팬게임이며 Pokémon 및 사용된 저작권 자산의 소유권을 주장하지 않습니다.
PokéRogue is a non-commercial fan game and claims no ownership of Pokémon or the copyrighted assets it uses.
