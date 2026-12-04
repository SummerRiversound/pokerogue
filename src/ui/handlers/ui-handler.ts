import { globalScene } from "#app/global-scene";
import type { Button } from "#enums/buttons";

/**
 * What a screen currently shows, as plain text for front ends that cannot see the canvas
 * (screen readers, text clients).
 */
export interface ScreenText {
  /** The message box text, with line breaks collapsed to spaces */
  message?: string;
  /** While the message box is still typing {@linkcode message} out, the part of it shown so far */
  typed?: string;
  /**
   * The name on the message box's name plate, while it shows one: who speaks a line of dialogue (a tutorial, a
   * trainer), or the reward {@linkcode message} describes
   */
  nameplate?: string;
  /**
   * The selectable options, in cursor order.
   * For a screen with no description of its own, every visible text in reading order instead.
   */
  options?: string[];
  /** Index into {@linkcode options} of the highlighted option */
  cursor?: number;
  /**
   * How the screen lays out its options, so a front end can draw them where the game does and the arrows visibly
   * move the cursor where they lead: runs of {@linkcode options}, in order, each drawn as `columns` cells a row
   * (1 for a list), top to bottom. Without groups the options are one list.
   * An empty option is a gap that keeps the cells after it in place; the cursor never lands on one.
   */
  groups?: {
    count: number;
    columns: number;
    /** The rows the screen shows when it scrolls the group: the first one and how many */
    shownRows?: { first: number; count: number };
    /** Whether the group sits to the right of the group before it, their first rows level */
    beside?: boolean;
  }[];
  /** Other text shown beside the options, such as what has been chosen so far */
  details?: string[];
}

/**
 * @param text - Text as drawn on the canvas
 * @returns The text without formatting tags, with line breaks collapsed to spaces
 */
export function stripScreenTextFormatting(text: string): string {
  return text
    .replace(/\[\/?[a-z]+(=[^\]]*)?\]/gi, "")
    .replace(/\s*\n\s*/g, " ")
    .trim();
}

/**
 * A basic abstract class to act as a holder and processor for UI elements.
 */
export abstract class UiHandler {
  protected cursor = 0;
  public active = false;

  abstract setup(): void;

  show(_args: any[]): boolean {
    this.active = true;

    return true;
  }

  abstract processInput(button: Button): boolean;

  getUi() {
    return globalScene.ui;
  }

  getCursor(): number {
    return this.cursor;
  }

  setCursor(cursor: number): boolean {
    const changed = this.cursor !== cursor;
    if (changed) {
      this.cursor = cursor;
    }

    return changed;
  }

  /**
   * Changes the style of the mouse cursor.
   * @see {@link https://developer.mozilla.org/en-US/docs/Web/CSS/cursor}
   * @param cursorStyle cursor style to apply
   */
  protected setMouseCursorStyle(cursorStyle: "pointer" | "default") {
    globalScene.input.manager.canvas.style.cursor = cursorStyle;
  }

  /**
   * Describe what this screen currently shows.
   * @returns The screen's text, or `undefined` if this screen does not describe itself yet
   */
  getScreenText(): ScreenText | undefined {
    return undefined;
  }

  clear() {
    this.active = false;
  }
  /**
   * To be implemented by individual handlers when necessary to free memory
   * Called when {@linkcode BattleScene} is reset
   */
  destroy(): void {}
}
