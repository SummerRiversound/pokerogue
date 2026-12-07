/*
 * The three looks the terminal client can draw a screen in, from one description of the screen.
 * Colours stay within the 16 standard terminal colours so any terminal theme shows them.
 */

/** One Pokémon on the field */
export interface FieldRow {
  foe: boolean;
  name: string;
  /** ♂ or ♀, drawn right after the name as the game does; none for a genderless Pokémon */
  gender?: string;
  /** What the info box shows by the name as icons: shiny ★, fusion ⇄, a foe already caught ◓, the Tera type */
  marks?: string[];
  level: number;
  hp: number;
  maxHp: number;
  /** A boss's HP bar is split into this many segments, each a shield the foe loses in turn */
  segments?: number;
  /** How far through its level a player's Pokémon is, 0 to 1, as its EXP bar shows */
  exp?: number;
  status?: string;
  /** Its types, as its info box shows them */
  types?: string[];
  /** Its stat stages that are not 0, each as the stat's name and the signed stage (`공격 +1`) */
  stages?: string[];
  /** The items it holds, as the modifier bar shows them */
  items?: string[];
  /** A foe's moves seen so far with their PP left, as the game's stats key flyout shows them */
  moves?: string[];
  /** Whether it is the target being chosen, which the game flashes */
  targeted?: boolean;
}

/** What the bottom line shows: key help, the search being typed, or a one-off notice */
export type Footer =
  | { kind: "keys"; keys: [key: string, does: string][] }
  | { kind: "search"; label: string; query: string; keys: [key: string, does: string][] }
  | { kind: "notice"; text: string };

/**
 * A run of options the game lays out together, as `columns` cells a row (1 for a list).
 * An empty option is a gap: a blank cell the cursor never lands on.
 */
export interface OptionGroup {
  /** How many of the frame's options, in order, belong to this group */
  count: number;
  columns: number;
  /** The rows the game shows when it scrolls the group; every row otherwise */
  shownRows?: { first: number; count: number };
  /** Drawn to the right of the group before it, their first rows level, instead of below it */
  beside?: boolean;
}

/** Everything one screen shows, before it is given a look */
export interface Frame {
  /** Facts for the top line (biome, wave, money) */
  status: string[];
  field: FieldRow[];
  /** What a mystery encounter's picture shows where the foes stand (its Pokémon, people and items), by name */
  picture?: string[];
  /** What the arena flyout lists: the weather, the terrain and each side's effects, one line per side */
  effects?: string[];
  /** Each side's items that belong to no one Pokémon (charms, lures), as the modifier bars show them */
  sideItems?: { you: string[]; foe: string[] };
  /** How wide the widest status name is, so the field keeps room for one before any Pokémon has it */
  statusWidth?: number;
  /** Recent messages, oldest first */
  log: string[];
  /** What the message box shows, as far as it is typed out, or the question the options answer */
  prompt?: string;
  options: string[];
  cursor?: number;
  /** How the options are laid out; without groups they are one list */
  groups?: OptionGroup[];
  /** What the screen shows besides the options (the highlighted move's power, a page of the summary), line by line */
  details: string[];
  /** Whether the game waits for Enter to go on */
  waiting: boolean;
  /** The name over the message (who speaks it, or the reward it describes), drawn as the game's name box */
  nameplate?: string;
  /** A tutorial covers the screen: everything but the message is dimmed, as under the game's overlay */
  dimmed?: boolean;
  footer: Footer;
}

/** Words the looks draw themselves, in the game's language */
export interface LookLabels {
  title: string;
  battle: string;
  log: string;
  /** Title for the message waiting for Enter */
  message: string;
  actions: string;
  you: string;
  foe: string;
  next: string;
  /** Heads a foe's moves seen so far */
  moves?: string;
}

export const LOOKS = ["panels", "minimal", "classic"] as const;
export type LookName = (typeof LOOKS)[number];

const ESC = "\u001b[";
/** Where an option's drawing starts and ends: escape codes the looks strip again, so they take no columns */
const hit = (index: number, text: string) => `${ESC}${index};1Y${text}${ESC}0;2Y`;
const style = (codes: string, text: string) => `${ESC}${codes}m${text}${ESC}0m`;
const COLOUR_CODE = new RegExp(`${"\u001b"}\\[[0-9;?]*[A-Za-z]`, "g");

/** @returns The text without colour codes */
export const stripAnsi = (text: string): string => text.replace(COLOUR_CODE, "");
const bold = (text: string) => style("1", text);
const dim = (text: string) => style("2", text);
const accent = (text: string) => style("36", text);
const border = (text: string) => style("90", text);
/** The highlighted row: white on blue, readable on light and dark themes alike */
const selected = (text: string) => style("1;97;44", text);
const keyCap = (text: string) => style("30;47", ` ${text} `);
/** A name plate over the message */
const plate = (name: string) => style("1;30;47", ` ${name} `);
/** Colour codes only, not the marks of where an option was drawn */
const COLOURS = new RegExp(`${"\u001b"}\\[[0-9;]*m`, "g");
/** Draw lines in one dim colour, as if behind the game's tutorial overlay; where options were drawn is kept */
const behind = (frame: Frame) => (line: string) => (frame.dimmed ? dim(line.replace(COLOURS, "")) : line);

const isWide = (code: number) =>
  (code >= 0x1100 && code <= 0x115f)
  || (code >= 0x2e80 && code <= 0xa4cf)
  || (code >= 0xac00 && code <= 0xd7a3)
  || (code >= 0xf900 && code <= 0xfaff)
  || (code >= 0xfe30 && code <= 0xfe4f)
  || (code >= 0xff00 && code <= 0xff60)
  || (code >= 0xffe0 && code <= 0xffe6)
  || (code >= 0x1f300 && code <= 0x1faff);

/** @returns How many terminal columns the text takes: wide (Korean, CJK) characters count two, colour codes none */
export function displayWidth(text: string): number {
  let width = 0;
  for (const char of stripAnsi(text)) {
    width += isWide(char.codePointAt(0) ?? 0) ? 2 : 1;
  }
  return width;
}

/** Cut plain text to fit `width` columns, ending with `…` when cut */
function cut(text: string, width: number): string {
  if (displayWidth(text) <= width) {
    return text;
  }
  let out = "";
  for (const char of text) {
    if (displayWidth(`${out + char}…`) > width) {
      break;
    }
    out += char;
  }
  return `${out}…`;
}

/** Fit plain text to exactly `width` columns, cutting or padding with spaces */
const fitPlain = (text: string, width: number) => {
  const shown = cut(text, width);
  return shown + " ".repeat(Math.max(0, width - displayWidth(shown)));
};

/**
 * HP as a 10-cell bar, coloured as the game colours it: green above half, yellow above a quarter, red below. A
 * boss's bar is cut into its segments by `│`. Only your own Pokémon show their HP as numbers, as in the game.
 */
function hpBar(row: FieldRow): { bar: string; numbers: string } {
  const ratio = row.maxHp > 0 ? row.hp / row.maxHp : 0;
  const filled = Math.min(10, Math.max(0, Math.ceil(ratio * 10)));
  const color = ratio > 0.5 ? "32" : ratio > 0.25 ? "33" : "31";
  const segments = row.segments ?? 1;
  const dividers = new Set(Array.from({ length: segments - 1 }, (_, i) => Math.round(((i + 1) * 10) / segments)));
  const cells = Array.from({ length: 10 }, (_, i) => (i < filled ? style(color, "█") : dim("░")));
  return {
    bar: cells.map((cell, i) => (dividers.has(i) ? `${border("│")}${cell}` : cell)).join(""),
    numbers: row.foe ? "" : style(color, `${row.hp}/${row.maxHp}`),
  };
}

/** The EXP bar under a player's Pokémon's HP, five cells */
const expBar = (exp: number) => {
  const filled = Math.min(5, Math.round(exp * 5));
  return `${dim("EXP")} ${style("36", "▰".repeat(filled))}${dim("▱".repeat(5 - filled))}`;
};

/** The name as the info box shows it: the name, ♂/♀ right after it, then its marks */
const nameText = (row: FieldRow) =>
  `${row.name}${row.gender ?? ""}${row.marks?.length ? ` ${row.marks.join(" ")}` : ""}`;

/** ♂ in blue and ♀ in pink, as the game colours them; only the colour changes, so the name stays bold */
const genderColours = (text: string) =>
  text.replace(/[♂♀]/g, sign => `${ESC}${sign === "♂" ? "94" : "95"}m${sign}${ESC}39m`);

/** A Pokémon's types joined as one word, `풀·독` */
const typesText = (row: FieldRow) => (row.types ?? []).join("·");

/**
 * How wide the field's columns are: the longest name and the longest types, within limits, and never narrower than
 * most names (six Korean syllables and a gender) and two types take, so a Pokémon coming or going rarely moves them
 */
const fieldColumns = (field: FieldRow[]) => ({
  name: Math.min(16, Math.max(...field.map(row => displayWidth(nameText(row))), 13)),
  types: Math.min(14, Math.max(...field.map(row => displayWidth(typesText(row))), 13)),
});

/**
 * The widest a Pokémon's line can be in this battle: its columns and every part a line can have (HP numbers, a status,
 * the EXP bar, a boss's segments), so what sits beside the field stays put as statuses come and Pokémon faint
 */
const fieldReach = (frame: Frame, columns: { name: number; types: number }): number => {
  const segments = Math.max(0, ...frame.field.map(row => (row.segments ?? 1) - 1));
  const status = Math.max(frame.statusWidth ?? 0, ...frame.field.map(row => displayWidth(row.status ?? "")));
  // side and mark, name, level, types, HP bar, numbers, status, EXP
  return 5 + columns.name + 7 + 1 + columns.types + 2 + 10 + segments + 8 + (status > 0 ? status + 1 : 0) + 11;
};

/** Lay styled parts out on lines of at most `width` columns, with `sep` between parts on one line */
function packParts(parts: string[], sep: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const part of parts) {
    const joined = line ? `${line}${sep}${part}` : part;
    if (line && displayWidth(joined) > width) {
      lines.push(line);
      line = part;
    } else {
      line = joined;
    }
  }
  return line ? [...lines, line] : lines;
}

/**
 * A Pokémon's line on the field (side, name, level, types, HP, status), and under it, when it has any, its stat
 * stages (raised in green, lowered in red) and held items
 */
const fieldLines = (
  row: FieldRow,
  labels: LookLabels,
  columns: { name: number; types: number },
  width: number,
): string[] => {
  const { bar, numbers } = hpBar(row);
  const side = dim(fitPlain(row.foe ? labels.foe : labels.you, 4));
  const status = row.status ? ` ${style("35", row.status)}` : "";
  const types = columns.types > 0 ? ` ${accent(fitPlain(typesText(row), columns.types))}` : "";
  const level = fitPlain(`Lv.${row.level}`, 6);
  const exp = row.exp === undefined ? "" : `  ${expBar(row.exp)}`;
  return [
    `${side}${targetMark(row)}${nameStyle(row)(genderColours(fitPlain(nameText(row), columns.name)))} ${level}${types}  ${bar}${numbers ? ` ${fitStyled(numbers, 7)}` : ""}${status}${exp}`,
    // Under it, indented past the side, wrapped to the field's width
    ...[...extraLines(row, width - 5), ...moveLines(row, labels, width - 5)].map(line => `     ${line}`),
  ];
};

/**
 * The field as the game lays it out, each side's Pokémon (foes first) followed by that side's items that belong to no
 * one Pokémon, indented as a Pokémon's own items are (where a Pokémon's line starts while none of the side's is
 * out, so they never sit under an empty space), then the arena's effects; every line within `width`
 */
const fieldBlock = (frame: Frame, labels: LookLabels, columns: { name: number; types: number }, width: number) => [
  ...pictureLines(frame, width - 5).map((line, i) => `${i === 0 ? dim(fitPlain(labels.foe, 4)) : "    "} ${line}`),
  ...[true, false].flatMap(foe => {
    const rows = frame.field.filter(row => row.foe === foe);
    const indent = rows.length > 0 ? "     " : "";
    return [
      ...rows.flatMap(row => fieldLines(row, labels, columns, width)),
      ...sideItemLines(frame, labels, foe, width - indent.length).map(line => `${indent}${line}`),
    ];
  }),
  ...effectLines(frame, width),
];

/** What a mystery encounter's picture shows, its names in bold, wrapped to `width`; none without a picture */
const pictureLines = (frame: Frame, width: number): string[] =>
  packParts(
    (frame.picture ?? []).map(name => bold(name)),
    dim(" · "),
    width,
  );

/** ▶ before the name of the target being chosen, where the game flashes it; a space otherwise */
const targetMark = (row: FieldRow) => (row.targeted ? accent("▶") : " ");
/** The name in bold, highlighted as the chosen row is while it is the target being chosen */
const nameStyle = (row: FieldRow) => (row.targeted ? selected : bold);

/** A foe's moves seen so far, after the label that heads them, wrapped to `width`; none when none is seen yet */
const moveLines = (row: FieldRow, labels: LookLabels, width: number): string[] => {
  const [first, ...rest] = row.moves ?? [];
  return first === undefined
    ? []
    : packParts([`${dim(`${labels.moves ?? "Moves"}:`)} ${first}`, ...rest], dim(" · "), width);
};

/** A comma after every item but the last, so items wrapped onto lines still read as a list */
const listParts = (items: string[]) => items.map((item, i) => dim(i < items.length - 1 ? `${item},` : item));

/**
 * One side's items that belong to no one Pokémon, wrapped to `width`, after the side's name and a colon, so they read
 * as the side's and not as the Pokémon's above them
 */
const sideItemLines = (frame: Frame, labels: LookLabels, foe: boolean, width: number): string[] => {
  const [first, ...rest] = listParts(frame.sideItems?.[foe ? "foe" : "you"] ?? []);
  return first === undefined
    ? []
    : packParts([`${dim(`${labels[foe ? "foe" : "you"]}:`)} ${first}`, ...rest], " ", width);
};

/** A Pokémon's stat stages and held items, wrapped to `width`; none when it has neither */
const extraLines = (row: FieldRow, width: number): string[] => {
  const stages = (row.stages ?? []).map(stage => style(/ -\d+$/.test(stage) ? "31" : "32", stage));
  // Items set two spaces apart from the stages before them
  const items = listParts(row.items ?? []).map((item, i) => (i === 0 && stages.length > 0 ? ` ${item}` : item));
  return packParts([...stages, ...items], " ", width).map(line => line.replace(/^ /, ""));
};

/** The arena flyout's lines, wrapped to `width`: each side's heading, then its effects */
const effectLines = (frame: Frame, width: number): string[] =>
  (frame.effects ?? []).flatMap(line => {
    const [, heading] = /^([^:]+): /.exec(line) ?? [];
    return wrapPlain(line, width).map((part, i) =>
      i === 0 && heading ? `${style("33", `${heading}:`)}${part.slice(heading.length + 1)}` : part,
    );
  });

/** The screen's details, each wrapped to `width`, so a long one (a move's description) is never cut */
const detailLines = (frame: Frame, width: number): string[] =>
  frame.details.flatMap(detail => wrapPlain(detail, width));

/** The options near the cursor (all of them when there is no cursor), as [index, text] pairs plus gap markers */
function visibleOptions(frame: Frame, rows = 15): (number | "gap")[] {
  const count = frame.options.length;
  const size = frame.cursor === undefined ? count : Math.min(rows, count);
  const first = Math.max(0, Math.min((frame.cursor ?? 0) - Math.floor(size / 2), count - size));
  const shown = Array.from({ length: size }, (_, i) => first + i);
  return [...(first > 0 ? ["gap" as const] : []), ...shown, ...(first + size < count ? ["gap" as const] : [])];
}

/**
 * The bottom lines in `width` columns: the keys with what they do, going on to another line where they do not all fit
 * on one, so no key is ever parted from its word.
 */
const footerLines = (footer: Footer, width: number): string[] => {
  if (footer.kind === "notice") {
    return [style("33", footer.text)];
  }
  const lines = [footer.kind === "search" ? `${accent(`${footer.label}:`)} ${footer.query}█` : ""];
  for (const [key, does] of footer.keys) {
    const item = `${keyCap(key)} ${does}`;
    const last = lines.at(-1) ?? "";
    const joined = last ? `${last}  ${item}` : item;
    if (last && displayWidth(joined) > width) {
      lines.push(item);
    } else {
      lines[lines.length - 1] = joined;
    }
  }
  return lines;
};

/** What parts the items of a line (a starter's counts, a Pokémon's moves) */
const SEPARATOR = " · ";

/**
 * Break plain text into lines of at most `width` columns. A line of items breaks between them, dropping the separator
 * there so no line ends on one; an item, or text with no items, breaks at spaces where it can and mid-word where it
 * must.
 */
function wrapPlain(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const item of text.split(SEPARATOR)) {
    const last = lines.at(-1);
    const joined = `${last}${SEPARATOR}${item}`;
    if (last !== undefined && displayWidth(joined) <= width) {
      lines[lines.length - 1] = joined;
    } else {
      lines.push(...wrapWords(item, width));
    }
  }
  return lines;
}

/** Break plain text into lines of at most `width` columns, at spaces where it can and mid-word where it must */
function wrapWords(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const joined = line ? `${line} ${word}` : word;
    if (displayWidth(joined) <= width) {
      line = joined;
      continue;
    }
    if (line) {
      lines.push(line);
    }
    line = "";
    for (const char of word) {
      if (displayWidth(line + char) > width) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
  }
  return [...lines, line];
}

/** The last `count` messages wrapped to `width`: older ones dim, the newest one plain */
/**
 * The newest messages that fit whole in `height` lines of `width`, oldest first: older ones dim, the newest plain.
 * A newest message taller than the room keeps its last lines.
 */
function logLinesWithin(log: string[], height: number, width: number): string[] {
  const lines: string[] = [];
  for (let i = log.length - 1; i >= 0; i--) {
    const wrapped = wrapPlain(log[i], width).map(part => (i === log.length - 1 ? part : dim(part)));
    if (lines.length + wrapped.length > height) {
      return lines.length > 0 ? lines : wrapped.slice(-height);
    }
    lines.unshift(...wrapped);
  }
  return lines;
}

const logLines = (log: string[], count: number, width: number) =>
  log
    .slice(-count)
    .flatMap((message, i, shown) => wrapPlain(message, width).map(part => (i === shown.length - 1 ? part : dim(part))));

/** The question above the options, in bold, wrapped to `width` */
const promptLines = (prompt: string, width: number) => wrapPlain(prompt, width).map(bold);

/** Lay out lines as one bordered box section, each line padded so the right border lines up */
function boxRows(lines: string[], inner: number): string[] {
  return lines.map(line => `${border("│")} ${fitStyled(line, inner - 2)} ${border("│")}`);
}

/** `fit` for text that already carries colour codes: pads by display width, cuts the plain text when too long */
function fitStyled(text: string, width: number): string {
  const plainWidth = displayWidth(text);
  if (plainWidth <= width) {
    return text + " ".repeat(width - plainWidth);
  }
  return fitPlain(stripAnsi(text), width);
}

/** A border line `left ─ title ───── right`, exactly `inner + 2` columns wide */
const rule = (left: string, title: string | undefined, right: string, inner: number) => {
  if (!title) {
    return border(`${left}${"─".repeat(inner)}${right}`);
  }
  const shown = cut(title, inner - 4);
  const fill = "─".repeat(Math.max(0, inner - 3 - displayWidth(shown)));
  return `${border(`${left}─ `)}${bold(shown)} ${border(`${fill}${right}`)}`;
};

/**
 * Cut a cell's text to `width`, keeping a last word with a number in it (a cost, a price) whole, unless that would
 * leave less than two letters of the rest: then the number goes, as a name cut to one letter says nothing (the
 * highlighted cell's full text is shown under its grid)
 */
function cutCell(text: string, width: number): string {
  const [, name, tail] = /^(.*) (\S*\d\S*)$/.exec(text) ?? [];
  if (displayWidth(text) <= width || tail === undefined) {
    return cut(text, width);
  }
  const room = width - displayWidth(tail) - 1;
  const twoLetters = displayWidth(Array.from(name).slice(0, 2).join(""));
  return room > twoLetters ? `${cut(name, room)} ${tail}` : cut(name, width);
}

/**
 * The width a screen's grids spread over when it has several groups: what the widest grid needs for its longest
 * option, so the grids line up with each other without spreading across a wide screen
 */
function gridSpread(frame: Frame, width: number): number {
  const grids: { columns: number; texts: string[] }[] = [];
  let start = 0;
  for (const group of frame.groups ?? []) {
    if (group.columns > 1) {
      grids.push({ columns: group.columns, texts: frame.options.slice(start, start + group.count) });
    }
    start += group.count;
  }
  const longest = Math.max(...grids.flatMap(({ texts }) => texts.map(displayWidth)), 1);
  return Math.min(width, Math.max(...grids.map(({ columns }) => columns * (longest + 4)), 0));
}

/**
 * The narrowest a grid cell's text is drawn (five Korean letters) before the grid shows only some of its columns,
 * unless its longest option is shorter
 */
const READABLE_CELL = 10;

/**
 * From about 120 columns, the options with the details to their right, as the game puts its info panels beside
 * its menus; `undefined` when there is too little room, or the options (groups side by side included) are too wide.
 * Grids too wide for that give up their padding and the ends of long names, down to readable cells, to keep the
 * details beside them (the starter screen's panel at 160 columns).
 * @param drawOptions - Draws the options in the given width
 * @param lineUpWith - A divider above to put this one under, when the options fit left of it
 * @returns The rows, and how wide the options are drawn
 */
function optionsBesideDetails(
  frame: Frame,
  width: number,
  drawOptions: (width: number) => string[],
  lineUpWith = 0,
): { rows: string[]; optionsWidth: number } | undefined {
  if (width < 110 || frame.details.length === 0 || frame.options.length === 0) {
    return;
  }
  // As wide as the options need: grid cells come padded, list rows (drawn here unpadded) as long as their text
  const needed = Math.max(
    ...optionRows(frame, width, text => `   ${text}`)
      .filter(line => stripAnsi(line).trim() !== "…")
      .map(displayWidth),
    1,
  );
  const fits = needed <= width * 0.6 && width - needed - 3 >= 40;
  // Narrowed grids leave the details a little less room, less still (down to 28 columns) when their cells would
  // not be readable, as the other choice puts the details under the grid
  const narrowest = width - 3 - 28;
  let narrowed = width - 3 - 36;
  while (!fits && narrowed <= narrowest && !gridsReadableAt(frame, narrowed)) {
    narrowed++;
  }
  if (!fits && narrowed > narrowest) {
    return;
  }
  const optionsWidth = fits ? (needed <= lineUpWith && width - lineUpWith - 3 >= 40 ? lineUpWith : needed) : narrowed;
  const options = drawOptions(optionsWidth);
  const details = detailLines(frame, width - optionsWidth - 3);
  // One line beside a taller column of options would stand alone in a mostly empty box (run info's held items key)
  if (details.length === 1 && options.length > 2) {
    return;
  }
  const rows = Array.from(
    { length: Math.max(options.length, details.length) },
    (_, i) => `${fitStyled(options[i] ?? "", optionsWidth)} ${border("│")} ${details[i] ?? ""}`,
  );
  return { rows, optionsWidth };
}

/** A group with where its options start among the frame's */
interface PlacedGroup {
  group: OptionGroup;
  start: number;
}

/** The frame's groups as bands: each a group and the groups drawn beside it */
function bandsOf(frame: Frame): PlacedGroup[][] {
  const bands: PlacedGroup[][] = [];
  let start = 0;
  for (const group of frame.groups ?? []) {
    const band = bands.at(-1);
    if (group.beside && band) {
      band.push({ group, start });
    } else {
      bands.push([{ group, start }]);
    }
    start += group.count;
  }
  return bands;
}

/**
 * How a grid is drawn in `width` columns: each cell's width, and which of its columns are shown. A grid whose cells
 * would be too narrow to read ({@linkcode READABLE_CELL}) shows only the columns that fit at a readable width, a
 * page of them at a time: the page holding the highlighted cell (the last page ends at the last column), so each
 * shown cell sits where the arrows lead from its neighbours, and moving off the page turns it.
 */
function gridLayout(
  frame: Frame,
  { group, start }: PlacedGroup,
  width: number,
): { cellWidth: number; firstColumn: number; shownColumns: number } {
  // The screen's only grid (the command menu, the moves) takes only the room its longest option needs, so short
  // options stay close together on a wide screen; grids among other groups spread over one width, as the game
  // spreads its rows (the shop over the rewards), so each keeps its place relative to the others
  const longest = Math.max(...frame.options.slice(start, start + group.count).map(displayWidth), 1);
  const share = Math.floor(width / group.columns);
  const cellWidth =
    frame.groups?.length === 1
      ? Math.min(share, longest + 4)
      : group.columns > 1
        ? Math.floor(gridSpread(frame, width) / group.columns)
        : Math.min(share, longest + 4);
  // Each cell: a space or the mark, its text, and a space, so a whole text never runs into the next cell's mark
  const readable = Math.min(longest, READABLE_CELL) + 2;
  // A page has a column each side for the « and » that say more columns lie there
  const shownColumns = Math.max(1, Math.floor((width - 2) / readable));
  if (group.columns === 1 || cellWidth >= readable || shownColumns >= group.columns) {
    return { cellWidth, firstColumn: 0, shownColumns: group.columns };
  }
  const cursor = frame.cursor ?? -1;
  const column = cursor >= start && cursor < start + group.count ? (cursor - start) % group.columns : 0;
  const firstColumn = Math.min(Math.floor(column / shownColumns) * shownColumns, group.columns - shownColumns);
  return { cellWidth: Math.min(Math.floor((width - 2) / shownColumns), longest + 4), firstColumn, shownColumns };
}

/** Whether every grid among the options keeps all its columns, each readable, when the options are `width` wide */
function gridsReadableAt(frame: Frame, width: number): boolean {
  let grids = 0;
  for (const band of bandsOf(frame)) {
    const widths = band.length > 1 ? bandWidths(frame, band, width) : undefined;
    for (const [i, placed] of band.entries()) {
      if (placed.group.columns > 1) {
        grids++;
        if (gridLayout(frame, placed, widths?.[i] ?? width).shownColumns < placed.group.columns) {
          return false;
        }
      }
    }
  }
  return grids > 0;
}

/**
 * A group of two or more columns as rows of equal cells, the highlighted cell marked as the look marks it; when
 * that cell's text had to be cut, it follows in full on a line of its own.
 */
function gridRows(
  frame: Frame,
  placed: PlacedGroup,
  width: number,
  /** Draws the highlighted cell, one column wider than its text, the mark first */
  cursorCell: (text: string) => string,
  /** Where to put the cut cell's full text instead of under the grid (a band beside others puts it under them all) */
  fullTexts?: string[],
): string[] {
  const { group, start } = placed;
  const { cellWidth, firstColumn, shownColumns } = gridLayout(frame, placed, width);
  const paged = shownColumns < group.columns;
  const allRows = Math.ceil(group.count / group.columns);
  const { first, count } = group.shownRows ?? { first: 0, count: allRows };
  const lines: string[] = first > 0 ? [dim("  …")] : [];
  let cutText: string | undefined;
  for (let row = first; row < Math.min(first + count, allRows); row++) {
    const cells: string[] = [];
    const rowStart = row * group.columns;
    for (let col = firstColumn; col < firstColumn + shownColumns && rowStart + col < group.count; col++) {
      const index = start + rowStart + col;
      const text = frame.options[index];
      // A cell keeps a blank after its text where another cell's mark may follow (and before a page's »), so a
      // whole text never runs into it; the row's last text may fill its cell
      const nextHasText = col + 1 < group.columns && rowStart + col + 1 < group.count && !!frame.options[index + 1];
      const room = paged || nextHasText ? cellWidth - 2 : cellWidth - 1;
      const shown = fitPlain(cutCell(text, room), cellWidth - 1);
      if (!text) {
        // A gap: blank, and nothing to click
        cells.push(` ${shown}`);
      } else if (frame.waiting) {
        cells.push(hit(index, dim(` ${shown}`)));
      } else if (index === frame.cursor) {
        cells.push(hit(index, cursorCell(shown)));
        cutText = cutCell(text, room) === text ? undefined : text;
      } else {
        cells.push(hit(index, ` ${shown}`));
      }
    }
    // A page of the columns says on each side whether this row goes on past it
    const before = paged ? (firstColumn > 0 && cells.length > 0 ? dim("«") : " ") : "";
    const after = paged && rowStart + firstColumn + shownColumns < Math.min(rowStart + group.columns, group.count);
    lines.push(`${before}${cells.join("")}${after ? dim("»") : ""}`);
  }
  // Marked apart from the cursor, so it never reads as a second one
  const full = cutText ? [accent(` › ${cutText}`)] : [];
  fullTexts?.push(...full);
  return [...lines, ...(first + count < allRows ? [dim("  …")] : []), ...(fullTexts ? [] : full)];
}

/**
 * The option rows, group by group with a blank line between. A list is cut to the rows near the cursor.
 * While the game waits for Enter the options cannot be used, so they are all dimmed and none is highlighted;
 * otherwise `mark` draws each list row.
 */
function optionRows(
  frame: Frame,
  width: number,
  mark: (text: string, isSelected: boolean) => string,
  cursorCell: (text: string) => string = text => selected(`▶${text}`),
): string[] {
  const listRow = (entry: number | "gap") => {
    if (entry === "gap") {
      return dim(fitPlain("  …", width));
    }
    return hit(
      entry,
      frame.waiting ? dim(`   ${frame.options[entry]}`) : mark(frame.options[entry], entry === frame.cursor),
    );
  };
  if (!frame.groups) {
    return visibleOptions(frame).map(listRow);
  }
  const groupRows = (placed: PlacedGroup): string[] => {
    const { group, start: first } = placed;
    if (group.columns > 1) {
      return gridRows(frame, placed, width, cursorCell);
    }
    const { first: top, count } = group.shownRows ?? { first: 0, count: group.count };
    const shown = Math.max(0, Math.min(count, group.count - top));
    return [
      ...(top > 0 ? [listRow("gap")] : []),
      ...Array.from({ length: shown }, (_, row) => listRow(first + top + row)),
      ...(top + shown < group.count ? [listRow("gap")] : []),
    ];
  };
  // A band whose groups do not fit side by side is drawn one group under another
  const blocks = bandsOf(frame).flatMap(band => {
    const widths = band.length > 1 ? bandWidths(frame, band, width) : undefined;
    return widths ? [sideBySide(frame, band, widths, cursorCell)] : band.map(groupRows);
  });
  return blocks.flatMap((rows, i) => (i > 0 ? ["", ...rows] : rows));
}

/**
 * How wide each group of a band is drawn side by side, or `undefined` when they do not fit.
 * Beside a grid, each group after it is as wide as its longest option, and a list at least as wide as a grid
 * cell's text and a mark (the starter screen's party column takes the grid's names), so the grid stays in place as
 * the list fills; the grid takes the rest. When that cuts the grid's cells, the list needs only a cut cell's room.
 * Beside a list (run info's party beside its summary), every group is as wide as its longest option, so they sit
 * side by side only when all of them fit whole.
 */
function bandWidths(frame: Frame, band: PlacedGroup[], width: number): number[] | undefined {
  const gap = 2;
  const longestOf = ({ group, start }: PlacedGroup) =>
    Math.max(...frame.options.slice(start, start + group.count).map(displayWidth), 1);
  const [head, ...sides] = band;
  const withHead = (sideWidths: number[]) => [
    width - sideWidths.reduce((total, w) => total + w + gap, 0),
    ...sideWidths,
  ];
  if (head.group.columns === 1) {
    const widths = withHead(sides.map(part => part.group.columns * (longestOf(part) + 2)));
    return widths[0] >= longestOf(head) + 3 ? widths : undefined;
  }
  /** The side widths when the grid's cells hold `cellText` columns of text */
  const sideWidths = (cellText: number) =>
    sides.map(part => {
      // Each cell: the mark, the longest option, and a space before the next cell
      const longest = part.group.columns === 1 ? Math.max(longestOf(part), cellText + 2) : longestOf(part);
      return Math.min(Math.floor(width * 0.4), part.group.columns * (longest + 2));
    });
  const widths = withHead(sideWidths(longestOf(head)));
  const { cellWidth } = gridLayout(frame, head, widths[0]);
  return cellWidth - 2 < longestOf(head) ? withHead(sideWidths(cellWidth - 2)) : widths;
}

/** A band of groups side by side, each `widths` wide */
function sideBySide(
  frame: Frame,
  band: PlacedGroup[],
  widths: number[],
  cursorCell: (text: string) => string,
): string[] {
  const gap = 2;
  // A scrolled grid starts with a `…` line; push the others down by it so first rows stay level
  const leads = band.map(({ group }) => ((group.shownRows?.first ?? 0) > 0 ? 1 : 0));
  // A cut cell's full text goes under the whole band, where it has the full width
  const fullTexts: string[] = [];
  const blocks = band.map((placed, i) => [
    ...new Array(Math.max(...leads) - leads[i]).fill(""),
    ...gridRows(frame, placed, widths[i], cursorCell, fullTexts),
  ]);
  const height = Math.max(...blocks.map(block => block.length));
  // The first group takes only the room it was drawn in, so the ones beside it stay close on a wide screen
  const used = [Math.min(widths[0], Math.max(...blocks[0].map(displayWidth), 1)), ...widths.slice(1)];
  return [
    ...Array.from({ length: height }, (_, row) =>
      blocks.map((block, i) => fitStyled(block[row] ?? "", used[i])).join(" ".repeat(gap)),
    ),
    ...fullTexts,
  ];
}

/** The message waiting for Enter, with ▼ Enter right after it */
const continueLines = (frame: Frame, labels: LookLabels, width: number): string[] => {
  // Glue ▼ Enter to the last word with no-break spaces, so wrapping never leaves it alone on a line
  const glued = labels.next.replace(/ /g, " ");
  const lines = wrapPlain(`${frame.prompt ?? ""} ${glued}`.trim(), width);
  const last = lines.at(-1) ?? "";
  const body = last.length > glued.length ? last.slice(0, last.length - glued.length - 1) : "";
  return [...lines.slice(0, -1).map(bold), body ? `${bold(body)} ${accent(labels.next)}` : accent(labels.next)];
};

/** The top line: the title on the left, the biome, wave and money at the right end, where status bars keep them */
const topLine = (title: string, frame: Frame, width: number) => {
  const status = frame.status.join(" · ");
  const room = width - displayWidth(title) - displayWidth(status) - 1;
  return room > 0 ? `${title}${" ".repeat(room)}${dim(status)} ` : fitStyled(`${title} ${dim(status)}`, width);
};

/** A: lazygit/k9s-like bordered sections for the field, the log and the options */
function panels(frame: Frame, labels: LookLabels, width: number): string {
  const inner = width - 2;
  const columns = fieldColumns(frame.field);
  const dimmed = behind(frame);
  /**
   * A section's title and rows; `split` marks a section of two columns, at that many columns in, with a title of its
   * own, from its row `from` on (a rule across the section starts the columns there; from the top by default)
   */
  const sections: [string | undefined, string[], ({ at: number; title: string; from?: number } | undefined)?][] = [];
  // From 120 columns the log sits beside the battle, where the field leaves the width empty, and shows more of itself.
  // The battle is as wide as its widest line can get, so the divider stays put while the battle goes on
  const fieldWidth = fieldReach(frame, columns);
  const logBeside = frame.log.length > 0 && width >= 120 && inner - 2 - fieldWidth - 3 >= 30;
  const fieldRows = fieldBlock(frame, labels, columns, logBeside ? fieldWidth : inner - 2).map(dimmed);
  if (fieldRows.length > 0 && logBeside) {
    const logWidth = inner - 2 - fieldWidth - 3;
    const height = Math.max(fieldRows.length, 4);
    // The newest message at the bottom, next to where the choices start
    const shown = logLinesWithin(frame.log, height, logWidth).map(dimmed);
    const log = [...new Array(height - shown.length).fill(""), ...shown];
    const rows = log.map((message, i) => `${fitStyled(fieldRows[i] ?? "", fieldWidth)} ${border("│")} ${message}`);
    sections.push([labels.battle, rows, { at: fieldWidth + 2, title: labels.log }]);
  } else {
    if (fieldRows.length > 0) {
      sections.push([labels.battle, fieldRows]);
    }
    if (frame.log.length > 0) {
      sections.push([labels.log, logLines(frame.log, 4, inner - 2).map(dimmed)]);
    }
  }
  const drawOptions = (room: number) =>
    // The mark sits right before the text, as in a grid cell, so the text does not move when it is highlighted
    optionRows(frame, room, (text, isSelected) => (isSelected ? selected(fitPlain(`  ▶${text}`, room)) : `   ${text}`));
  // Beside the details, the options line up under the battle's width when the log sits beside it, so one divider
  // runs down both sections
  const logSplit = sections.find(section => section[2])?.[2];
  const beside = optionsBesideDetails(frame, inner - 2, drawOptions, logSplit ? logSplit.at - 2 : 0);
  const besideRows = beside?.rows.map(dimmed);
  const options = besideRows ?? drawOptions(inner - 2).map(dimmed);
  // Narrower, the details sit under the options, past a dotted rule
  const details =
    frame.details.length > 0 && !besideRows
      ? [...(options.length > 0 ? [border("┄".repeat(inner - 2))] : []), ...detailLines(frame, inner - 2).map(dimmed)]
      : [];
  const below = [...(options.length > 0 ? ["", ...options] : []), ...details];
  // The message box is titled with the name plate, where the game puts its name box: in the plate's colours, spaced
  // by the border as every title is
  const messageTitle = frame.nameplate ? style("1;30;47", frame.nameplate) : labels.message;
  // The divider between options and details meets the borders: a rule under the lines above the options starts it
  const split = beside && { at: beside.optionsWidth + 2, title: "" };
  /** The section's rows: its lines on top, then the options with their details beside or under them */
  const under = (head: string[]) => (besideRows ? [...head, ...besideRows] : [...head, ...below]);
  const splitUnder = (head: string[]) => split && { ...split, from: head.length };
  if (frame.waiting) {
    const head = continueLines(frame, labels, inner - 2);
    sections.push([messageTitle, under(head), splitUnder(head)]);
  } else if (frame.prompt !== undefined && (frame.nameplate || options.length + details.length === 0)) {
    // A message on its own (still typing, or shown for a moment before the next) or one under a name plate stays in
    // the message box, even while nothing of it is typed yet
    const head = promptLines(frame.prompt, inner - 2);
    sections.push([messageTitle, under(head), splitUnder(head)]);
  } else if (options.length + details.length > 0 || frame.prompt) {
    // A short question titles the box (left of the divider when the details sit beside the options); a long one
    // goes inside it, wrapped, so none of it is cut
    const titleRoom = split ? split.at - 4 : inner - 6;
    const fitsTitle = !frame.prompt || displayWidth(frame.prompt) <= titleRoom;
    const head = fitsTitle ? [] : promptLines(frame.prompt ?? "", inner - 2);
    sections.push([
      fitsTitle ? (frame.prompt ?? labels.actions) : labels.actions,
      [...head, ...options, ...details],
      splitUnder(head),
    ]);
  }

  const lines = [dimmed(topLine(style("1;30;46", ` ${labels.title} `), frame, width))];
  // A border line under a two-column section meets its divider with ┴; one over it with ┬, titling each column
  const ruleOver = (
    left: string,
    right: string,
    title: string | undefined,
    above?: { at: number },
    split?: { at: number; title: string },
  ) => {
    // ┴ ends the divider above, ┬ starts this one, ┼ where one carries on into the other
    const joins = new Map<number, string>(above ? [[above.at, "┴"]] : []);
    if (split) {
      joins.set(split.at, joins.has(split.at) ? "┼" : "┬");
    }
    const ats = [...joins.keys()].sort((a, b) => a - b);
    // Each piece runs up to the next junction: the first carries the title, the one after the split its own title
    return [...ats, inner]
      .map((at, i) => {
        const from = i === 0 ? 0 : ats[i - 1] + 1;
        const pieceTitle = i === 0 ? title : ats[i - 1] === split?.at ? split.title : undefined;
        return rule(i === 0 ? left : "", pieceTitle, joins.get(at) ?? right, at - from);
      })
      .join("");
  };
  sections.forEach(([title, rows, split], i) => {
    const above = sections[i - 1]?.[2];
    const from = split?.from ?? 0;
    lines.push(
      ruleOver(i === 0 ? "┌" : "├", i === 0 ? "┐" : "┤", title, above, from > 0 ? undefined : split),
      ...boxRows(from > 0 ? rows.slice(0, from) : rows, inner),
      ...(from > 0 ? [ruleOver("├", "┤", undefined, undefined, split), ...boxRows(rows.slice(from), inner)] : []),
    );
  });
  if (sections.length > 0) {
    lines.push(ruleOver("└", "┘", undefined, sections.at(-1)?.[2]));
  }
  lines.push(...footerLines(frame.footer, width).map(line => fitStyled(line, width)));
  return lines.join("\n");
}

/** B: Charm-like, no borders, only weight, colour and dimming */
function minimal(frame: Frame, labels: LookLabels, width: number): string {
  const columns = fieldColumns(frame.field);
  const dimmed = behind(frame);
  const lines = [dimmed(topLine(bold(accent(labels.title)), frame, width)), ""];
  if (frame.field.length > 0 || frame.picture?.length) {
    lines.push(...[...fieldBlock(frame, labels, columns, width - 2)].map(line => dimmed(`  ${line}`)), "");
  }
  if (frame.log.length > 0) {
    lines.push(...logLines(frame.log, 4, width - 2).map(line => dimmed(`  ${line}`)), "");
  }
  if (frame.nameplate && (frame.waiting || frame.prompt !== undefined)) {
    lines.push(`  ${plate(frame.nameplate)}`);
  }
  if (frame.waiting) {
    lines.push(...continueLines(frame, labels, width - 2).map(line => `  ${line}`), "");
  } else if (frame.prompt) {
    // A message under a name plate (a reward's description) is set apart from the options; a question is not
    lines.push(...promptLines(frame.prompt, width - 2).map(line => `  ${line}`), ...(frame.nameplate ? [""] : []));
  }
  const drawOptions = (room: number) =>
    optionRows(
      frame,
      room,
      (text, isSelected) => (isSelected ? bold(accent(`❯ ${text}`)) : dim(`  ${text}`)),
      text => bold(accent(`❯${text}`)),
    );
  const besideRows = optionsBesideDetails(frame, width - 4, drawOptions)?.rows;
  lines.push(
    // Indented as the message is, grids included, so the choices line up under the question
    ...(besideRows ?? drawOptions(width - 4)).map(line => dimmed(line && `  ${line}`)),
    // Narrower, the details sit under a bar of their own, apart from the options
    ...(frame.details.length > 0 && !besideRows ? [""] : []),
    ...(besideRows ? [] : detailLines(frame, width - 6)).map(line => dimmed(`  ${border("│")} ${line}`)),
    "",
    ...footerLines(frame.footer, width),
  );
  return lines.map(line => fitStyled(line, width).trimEnd()).join("\n");
}

/** C: like the original game, the field on top and double-line boxes for the message and the options */
function classic(frame: Frame, labels: LookLabels, width: number): string {
  const inner = width - 2;
  const dimmed = behind(frame);
  const lines: string[] = [];
  // Foes stand on the right, as on the game's field, their info boxes lined up at the widest one's left edge
  for (const foe of [true, false]) {
    const room = width - 4;
    const boxes = frame.field
      .filter(row => row.foe === foe)
      .map(row => {
        const { bar, numbers } = hpBar(row);
        const types = row.types?.length ? ` ${accent(typesText(row))}` : "";
        const status = row.status ? ` ${style("35", row.status)}` : "";
        const exp = row.exp === undefined ? "" : `  ${expBar(row.exp)}`;
        return {
          row,
          nameLine: `${nameStyle(row)(genderColours(nameText(row)))} ${dim(`Lv.${row.level}`)}${types}${status}`,
          hpLine: `${dim("HP")} ${bar}${numbers ? ` ${numbers}` : ""}${exp}`,
          extras: [...extraLines(row, room), ...moveLines(row, labels, room)],
        };
      });
    const items = sideItemLines(frame, labels, foe, room);
    // A mystery encounter's picture stands where the foes do
    const picture = foe ? pictureLines(frame, room) : [];
    if (boxes.length + items.length + picture.length === 0) {
      continue;
    }
    const boxWidth = Math.max(
      ...boxes.flatMap(({ nameLine, hpLine, extras }) => [nameLine, hpLine, ...extras]).map(displayWidth),
      ...items.map(displayWidth),
      ...picture.map(displayWidth),
    );
    const indent = foe ? " ".repeat(Math.max(2, width - 2 - boxWidth)) : "  ";
    lines.push(...picture.map(line => dimmed(indent + line)));
    for (const { row, nameLine, hpLine, extras } of boxes) {
      lines.push(
        dimmed(indent.slice(0, -1) + targetMark(row) + nameLine),
        dimmed(indent + hpLine),
        ...extras.map(extra => dimmed(indent + extra)),
      );
    }
    lines.push(...items.map(item => dimmed(indent + item)));
  }
  lines.push(...effectLines(frame, width - 1).map(line => dimmed(` ${line}`)));
  lines.push(dim(` ${[labels.title, ...frame.status].join(" · ")}`));

  /** A double-line box; `splitAt` puts ╤ and ╧ on its edges where a divider inside it runs, that many columns in */
  const box = (rows: string[], boxInner = inner, splitAt?: number) => {
    const edge = (left: string, join: string, right: string) =>
      border(
        splitAt === undefined
          ? `${left}${"═".repeat(boxInner)}${right}`
          : `${left}${"═".repeat(splitAt)}${join}${"═".repeat(boxInner - splitAt - 1)}${right}`,
      );
    return [
      edge("╔", "╤", "╗"),
      ...rows.map(row => `${border("║")} ${fitStyled(row, boxInner - 2)} ${border("║")}`),
      edge("╚", "╧", "╝"),
    ];
  };
  // Dimmed and unmarked while the game waits for Enter, as in `optionRows`
  const mark = (text: string, isSelected: boolean) => {
    if (frame.waiting) {
      return dim(` ${text}`);
    }
    return isSelected ? selected(`▶${text}`) : ` ${text}`;
  };
  // From 120 columns a small menu with nothing to detail (the command menu) sits right of the message box, as the
  // game's command box does
  const menu = optionRows(frame, Math.floor(width * 0.4), mark);
  const menuWidth = Math.max(...menu.map(displayWidth), 0);
  const small = frame.options.length > 0 && frame.options.length <= 8 && (frame.groups?.length ?? 1) === 1;
  const beside = width >= 120 && small && frame.details.length === 0 && menuWidth < width * 0.4;
  // The menu's box keeps one width for every small menu, so the message box beside it never changes width
  const menuInner = Math.max(menuWidth + 2, Math.floor(width * 0.3));
  const messageInner = beside ? inner - menuInner - 2 : inner;
  const last = frame.waiting
    ? continueLines(frame, labels, messageInner - 2)
    : promptLines(frame.prompt ?? "", messageInner - 2).filter(line => stripAnsi(line));
  const messages = [...logLines(frame.log, 2, messageInner - 2).map(dimmed), ...last];
  // The name plate sits on the message box's top edge, as the game's name box does
  if (frame.nameplate && messages.length > 0) {
    lines.push(` ${plate(frame.nameplate)}`);
  }
  if (beside) {
    // The two boxes as tall as the taller one's rows, their edges level as the game draws them; with no message, the
    // menu alone, where it sits
    const height = messages.length > 0 ? Math.max(messages.length, menu.length) : menu.length;
    const tall = (rows: string[]) => [...rows, ...new Array(height - rows.length).fill("")];
    const left = messages.length > 0 ? box(tall(messages), messageInner) : [];
    const right = box(tall(menu.map(dimmed)), menuInner);
    const blank = " ".repeat(messageInner + 2);
    lines.push(
      ...Array.from({ length: Math.max(left.length, right.length) }, (_, i) => (left[i] ?? blank) + (right[i] ?? "")),
    );
  } else {
    if (messages.length > 0) {
      lines.push(...box(messages));
    }
    if (frame.options.length > 0) {
      // The details beside the options from 120 columns, as the game's info panel sits by its menu; narrower,
      // under a divider in the same box
      const details = detailLines(frame, inner - 2);
      const beside = optionsBesideDetails(frame, inner - 2, room => optionRows(frame, room, mark));
      lines.push(
        ...box(
          (
            beside?.rows ?? [
              ...optionRows(frame, inner - 2, mark),
              ...(details.length > 0 ? [border("─".repeat(inner - 2)), ...details] : []),
            ]
          ).map(dimmed),
          inner,
          beside && beside.optionsWidth + 2,
        ),
      );
    } else if (frame.details.length > 0) {
      lines.push(...box(detailLines(frame, inner - 2).map(dimmed)));
    }
  }
  lines.push(...footerLines(frame.footer, width));
  return lines.map(line => fitStyled(line, width).trimEnd()).join("\n");
}

/**
 * A frame drawn over the one before without clearing the screen first, so it never flickers: each line overwrites its
 * row, a line narrower than the terminal clears what is left of its row, and the rows below the frame are cleared.
 * A line as wide as the terminal gets no clear after it: there the cursor waits on the last column, and xterm and the
 * terminals like it clear that column too, a box's right border with it. Terminals that support it show the frame all
 * at once (synchronized output); others ignore the codes.
 */
export const onScreen = (frame: string, width: number): string =>
  `${ESC}?2026h${ESC}H${frame
    .split("\n")
    .map(line => (displayWidth(line) < width ? `${line}${ESC}K` : line))
    .join("\n")}${ESC}J${ESC}?2026l`;

/** Where an option was drawn: its line and the columns it takes, `from` included and `to` not */
export interface OptionHit {
  index: number;
  row: number;
  from: number;
  to: number;
}

/** Draw a screen in the given look, at most `width` columns wide (at least 40, below which nothing fits) */
export function renderLook(look: LookName, frame: Frame, labels: LookLabels, width: number): string {
  return renderLookWithHits(look, frame, labels, width).text;
}

/** Draw a screen like {@linkcode renderLook}, and say where each option was drawn so a click can find it */
export function renderLookWithHits(
  look: LookName,
  frame: Frame,
  labels: LookLabels,
  width: number,
): { text: string; hits: OptionHit[] } {
  const drawn = { panels, minimal, classic }[look](frame, labels, Math.max(40, width));
  const hits: OptionHit[] = [];
  const text = drawn
    .split("\n")
    .map((line, row) => {
      let out = "";
      let column = 0;
      let open: { index: number; from: number } | undefined;
      for (const part of line.match(TOKEN) ?? []) {
        const [, index, edge] = HIT_CODE.exec(part) ?? [];
        if (edge === "1") {
          open = { index: Number(index), from: column };
        } else if (edge === "2") {
          if (open) {
            hits.push({ ...open, row, to: column });
          }
          open = undefined;
        } else {
          column += part.startsWith("\u001b") ? 0 : displayWidth(part);
          out += part;
        }
      }
      return out;
    })
    .join("\n");
  return { text, hits };
}

/** One escape code or one character */
const TOKEN = new RegExp(`${"\u001b"}\\[[0-9;?]*[A-Za-z]|.`, "gsu");
const HIT_CODE = new RegExp(`^${"\u001b"}\\[(\\d+);([12])Y$`);
