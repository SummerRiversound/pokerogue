/*
 * A loading screen shown from the moment the terminal client starts until its first screen is drawn.
 * Import this before anything else: loading the game's files takes most of the wait, and this module
 * runs before any of them.
 */

const korean = (process.env.POKEROGUE_TERM_LANG ?? process.env.LANG ?? "").startsWith("ko");
const spinner = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
const startedAt = Date.now();
let stage = korean ? "게임 파일을 불러오는 중" : "Loading the game files";
let tick = 0;
let timer: ReturnType<typeof setInterval> | undefined;

const draw = () => {
  const seconds = Math.floor((Date.now() - startedAt) / 1000);
  const title = korean ? "포켓로그" : "PokéRogue";
  process.stdout.write(
    `\u001b[2J\u001b[H\n  \u001b[1;36m${title}\u001b[0m\n\n  \u001b[36m${spinner[tick++ % spinner.length]}\u001b[0m ${stage}… \u001b[2m${seconds}s\u001b[0m\n`,
  );
};

/** Show the loading screen (again), naming what is being done */
export function startLoading(text?: string): void {
  if (!process.stdout.isTTY) {
    return;
  }
  stage = text ?? stage;
  draw();
  timer ??= setInterval(draw, 100);
}

/** Stop the loading screen before drawing anything else */
export function stopLoading(): void {
  clearInterval(timer);
  timer = undefined;
}

// Play on the terminal's alternate screen with the cursor hidden; the client gives the screen back when it ends
if (process.stdout.isTTY) {
  process.stdout.write("\u001b[?1049h\u001b[?25l");
}
startLoading();
