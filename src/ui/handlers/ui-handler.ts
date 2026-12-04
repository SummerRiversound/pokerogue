import { globalScene } from "#app/global-scene";
import type { Button } from "#enums/buttons";

/**
 * What a screen currently shows, as plain text for front ends that cannot see the canvas
 * (screen readers, text clients).
 */
export interface ScreenText {
  /** The message box text, with line breaks collapsed to spaces */
  message?: string;
  /**
   * The selectable options, in cursor order.
   * For a screen with no description of its own, every visible text in reading order instead.
   */
  options?: string[];
  /** Index into {@linkcode options} of the highlighted option */
  cursor?: number;
  /**
   * How the screen lays out its options: runs of {@linkcode options}, in order, each drawn as `columns` cells a row
   * (1 for a list). Without groups the options are one list.
   */
  groups?: {
    count: number;
    columns: number;
    /** The rows the screen shows when it scrolls the group: the first one and how many */
    shownRows?: { first: number; count: number };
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
