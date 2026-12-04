import { describe, expect, it, vi } from "vitest";
import { createTimedTweens } from "../../../scripts/terminal/timed-tweens";

/** A tween manager on a hand-moved clock */
function setup() {
  let time = 0;
  const tweens = createTimedTweens(() => time);
  const advance = (ms: number) => {
    time += ms;
    tweens.update();
  };
  return { tweens, advance };
}

describe("Terminal client - tweens that take their time", () => {
  it("completes a tween only after its delay and duration have passed", () => {
    const { tweens, advance } = setup();
    const onComplete = vi.fn();
    tweens.add({ targets: {}, delay: 100, duration: 200, onComplete });
    advance(299);
    expect(onComplete).not.toHaveBeenCalled();
    advance(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    advance(1000);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("takes Phaser's default duration of one second when none is given", () => {
    const { tweens, advance } = setup();
    const onComplete = vi.fn();
    tweens.add({ targets: {}, onComplete });
    advance(999);
    expect(onComplete).not.toHaveBeenCalled();
    advance(1);
    expect(onComplete).toHaveBeenCalled();
  });

  it("moves numeric properties toward their end values and lands on them", () => {
    const { tweens, advance } = setup();
    const target = { alpha: 0, x: 10 };
    const seen: number[] = [];
    tweens.add({ targets: target, alpha: 1, x: "+=20", duration: 100, onUpdate: () => seen.push(target.alpha) });
    advance(50);
    expect(target.alpha).toBeCloseTo(0.5);
    expect(target.x).toBeCloseTo(20);
    advance(50);
    expect(target).toEqual({ alpha: 1, x: 30 });
    expect(seen.length).toBeGreaterThan(0);
  });

  it("skips missing targets and still completes", () => {
    const { tweens, advance } = setup();
    const onComplete = vi.fn();
    const target = { alpha: 0 };
    tweens.add({ targets: [null, target, undefined], alpha: 1, duration: 10, onComplete });
    advance(10);
    expect(target.alpha).toBe(1);
    expect(onComplete).toHaveBeenCalled();
  });

  it("counts a counter from its start to its end value, reporting it through getValue", () => {
    const { tweens, advance } = setup();
    const values: number[] = [];
    tweens.addCounter({ from: 10, to: 20, duration: 100, onUpdate: t => values.push(t.getValue()!) });
    advance(50);
    advance(50);
    expect(values).toEqual([15, 20]);
  });

  it("calls onRepeat between repeats and onComplete after the last, so a repeated counter paces its steps", () => {
    const { tweens, advance } = setup();
    const events: string[] = [];
    tweens.addCounter({
      repeat: 2,
      yoyo: true,
      duration: 100,
      repeatDelay: 50,
      onRepeat: () => events.push("repeat"),
      onComplete: () => events.push("complete"),
    });
    advance(200);
    expect(events).toEqual(["repeat"]);
    advance(250);
    expect(events).toEqual(["repeat", "repeat"]);
    advance(250);
    expect(events).toEqual(["repeat", "repeat", "complete"]);
  });

  it("never completes a tween that repeats forever", () => {
    const { tweens, advance } = setup();
    const onComplete = vi.fn();
    const target = {};
    tweens.add({ targets: target, duration: 10, repeat: -1, onComplete });
    advance(10_000);
    expect(onComplete).not.toHaveBeenCalled();
    expect(tweens.getTweensOf(target)).toHaveLength(1);
  });

  it("does not complete a stopped tween, nor one killed through its target", () => {
    const { tweens, advance } = setup();
    const onComplete = vi.fn();
    const target = {};
    tweens.add({ targets: target, duration: 100, onComplete }).stop();
    tweens.add({ targets: target, duration: 100, onComplete });
    expect(tweens.getTweensOf(target)).toHaveLength(1);
    tweens.killTweensOf(target);
    advance(1000);
    expect(onComplete).not.toHaveBeenCalled();
    expect(tweens.getTweensOf(target)).toHaveLength(0);
  });

  it("holds a paused tween in place until it resumes", () => {
    const { tweens, advance } = setup();
    const onComplete = vi.fn();
    const tween = tweens.add({ targets: {}, duration: 100, onComplete });
    advance(50);
    tween.pause();
    advance(1000);
    expect(onComplete).not.toHaveBeenCalled();
    tween.resume();
    advance(50);
    expect(onComplete).toHaveBeenCalled();
  });

  it("runs a chain's tweens one after another, then completes the chain", () => {
    const { tweens, advance } = setup();
    const events: string[] = [];
    const target = {};
    tweens.chain({
      targets: target,
      tweens: [
        { duration: 100, onComplete: () => events.push("first") },
        { duration: 100, onComplete: () => events.push("second") },
      ],
      onComplete: () => events.push("chain"),
    });
    advance(100);
    expect(events).toEqual(["first"]);
    advance(50);
    expect(events).toEqual(["first"]);
    advance(50);
    expect(events).toEqual(["first", "second", "chain"]);
  });

  it("starts a looping chain over again instead of completing it", () => {
    const { tweens, advance } = setup();
    const done: string[] = [];
    tweens.chain({
      loop: -1,
      loopDelay: 100,
      tweens: [{ targets: {}, duration: 100, onComplete: () => done.push("step") }],
      onComplete: () => done.push("chain"),
    });
    advance(100);
    advance(100);
    advance(100);
    expect(done).toEqual(["step", "step"]);
  });

  it("starts a tween added from a callback from the moment it was added", () => {
    const { tweens, advance } = setup();
    const onComplete = vi.fn();
    tweens.add({
      targets: {},
      duration: 100,
      onComplete: () => tweens.add({ targets: {}, duration: 100, onComplete }),
    });
    // The first ends during the update at 150, which adds the second
    advance(150);
    advance(99);
    expect(onComplete).not.toHaveBeenCalled();
    advance(1);
    expect(onComplete).toHaveBeenCalled();
  });
  it("runs faster under a time scale, as the egg drop does when skipped, chains included", () => {
    const { tweens, advance } = setup();
    const events: string[] = [];
    tweens.add({ targets: {}, duration: 1000, onComplete: () => events.push("tween") }).setTimeScale(50);
    tweens
      .chain({
        tweens: [
          { targets: {}, duration: 1000, onComplete: () => events.push("first") },
          { targets: {}, duration: 1000, onComplete: () => events.push("second") },
        ],
      })
      .setTimeScale(50);
    advance(19);
    expect(events).toEqual([]);
    advance(1);
    expect(events).toEqual(["tween", "first"]);
    advance(20);
    expect(events).toEqual(["tween", "first", "second"]);
  });

  it("reports its duration and the time it has run, so a caller can take over the time left", () => {
    const { tweens, advance } = setup();
    const tween = tweens.add({ targets: {}, delay: 50, duration: 200 });
    advance(100);
    expect(tween.duration - tween.elapsed).toBe(150);
  });

  it("takes a duration that is not a finite number as missing, so the tween still ends", () => {
    const { tweens, advance } = setup();
    const onComplete = vi.fn();
    tweens.add({ targets: {}, duration: Number.NaN, delay: Number.NaN, onComplete });
    advance(1000);
    expect(onComplete).toHaveBeenCalled();
  });

  it("calls onYoyo each time a yoyo turns back, and onLoop each time a loop starts over", () => {
    const { tweens, advance } = setup();
    const events: string[] = [];
    tweens.add({ targets: {}, duration: 100, yoyo: true, repeat: 1, onYoyo: () => events.push("yoyo") });
    tweens.add({ targets: {}, duration: 100, loop: 2, onLoop: () => events.push("loop") });
    advance(100);
    expect(events).toEqual(["yoyo", "loop"]);
    advance(100);
    expect(events).toEqual(["yoyo", "loop", "loop"]);
    advance(100);
    advance(1000);
    expect(events).toEqual(["yoyo", "loop", "loop", "yoyo"]);
  });

  it("holds a chain made paused until it is played", () => {
    const { tweens, advance } = setup();
    const onComplete = vi.fn();
    const chain = tweens.chain({ paused: true, tweens: [{ targets: {}, duration: 100, onComplete }] });
    advance(1000);
    expect(onComplete).not.toHaveBeenCalled();
    chain.play();
    advance(100);
    expect(onComplete).toHaveBeenCalled();
  });
});
