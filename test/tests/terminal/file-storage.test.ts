import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFileStorage } from "../../../scripts/terminal/file-storage";

describe("Terminal client - browser storage kept in a file", () => {
  let dir: string;
  let path: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "term-storage-"));
    path = join(dir, "nested", "save.json");
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("exposes stored keys as own enumerable properties, as Web Storage does", () => {
    const storage = createFileStorage(path);
    storage.setItem("tutorials", "{}");
    expect(Object.hasOwn(storage, "tutorials")).toBe(true);
    expect(Object.hasOwn(storage, "missing")).toBe(false);
    expect(Object.keys(storage)).toEqual(["tutorials"]);
    expect("tutorials" in storage).toBe(true);
    expect((storage as any).tutorials).toBe("{}");
  });

  it("does not list its methods as keys", () => {
    const storage = createFileStorage(path);
    expect(Object.keys(storage)).toEqual([]);
    expect(Object.hasOwn(storage, "getItem")).toBe(false);
    expect(typeof storage.getItem).toBe("function");
  });

  it("gets, sets, removes and clears items, with length and key", () => {
    const storage = createFileStorage(path);
    expect(storage.getItem("a")).toBeNull();
    storage.setItem("a", "1");
    storage.setItem("b", 2 as unknown as string);
    expect(storage.getItem("b")).toBe("2");
    expect(storage.length).toBe(2);
    expect(storage.key(0)).toBe("a");
    expect(storage.key(5)).toBeNull();
    storage.removeItem("a");
    expect(storage.getItem("a")).toBeNull();
    expect(storage.length).toBe(1);
    storage.clear();
    expect(storage.length).toBe(0);
  });

  it("keeps an item named like a method apart from the method", () => {
    const storage = createFileStorage(path);
    storage.setItem("getItem", "x");
    expect(storage.getItem("getItem")).toBe("x");
  });

  it("treats property writes and deletes as setItem and removeItem", () => {
    const storage = createFileStorage(path);
    (storage as any).a = 5;
    expect(storage.getItem("a")).toBe("5");
    delete (storage as any).a;
    expect(storage.getItem("a")).toBeNull();
  });

  it("survives a restart: a second storage on the same file sees every key", () => {
    const first = createFileStorage(path);
    first.setItem("tutorials_guest", '{"INTRO":true}');
    first.setItem("seenDialogues_guest", '{"x":true}');
    first.removeItem("seenDialogues_guest");

    const second = createFileStorage(path);
    expect(Object.keys(second)).toEqual(["tutorials_guest"]);
    expect(Object.hasOwn(second, "tutorials_guest")).toBe(true);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ tutorials_guest: '{"INTRO":true}' });
  });
});
