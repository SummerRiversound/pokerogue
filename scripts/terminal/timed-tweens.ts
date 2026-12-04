/*
 * A stand-in for Phaser's tween manager that takes the game's own time: a tween finishes after its delay, duration,
 * repeats and holds, as in the browser, instead of at once like the test harness's stand-in. Nothing is drawn, so
 * it only moves plain numeric properties (linearly) and calls the game's callbacks at the moments Phaser would.
 */

type Config = Record<string, any>;

export interface TimedTween {
  targets: object[];
  /** The time the tween takes in all, delay included (one run through, for one that repeats forever) */
  readonly duration: number;
  /** The time it has run so far, delay included */
  readonly elapsed: number;
  getValue(): number | null;
  isPlaying(): boolean;
  pause(): TimedTween;
  resume(): TimedTween;
  play(): TimedTween;
  stop(): TimedTween;
  remove(): TimedTween;
  destroy(): void;
  /** Run faster (above 1) or slower (below 1) from now on */
  setTimeScale(scale: number): TimedTween;
}

export interface TimedChain extends TimedTween {
  currentTween: TimedTween | undefined;
}

/** Settings of a tween config that are not properties to move */
const SETTINGS = new Set([
  "targets",
  "delay",
  "duration",
  "ease",
  "easing",
  "easeParams",
  "hold",
  "repeat",
  "repeatDelay",
  "yoyo",
  "flipX",
  "flipY",
  "loop",
  "loopDelay",
  "completeDelay",
  "paused",
  "persist",
  "props",
  "interpolation",
  "from",
  "to",
  "tweens",
  "callbackScope",
  "onCompleteParams",
]);

/** A time setting, or the fallback when it is missing or not a finite number (a NaN the game computed, say) */
const time = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;
/** The targets as a list, without the missing ones the game sometimes passes (an empty field slot) */
const asArray = (targets: unknown): object[] =>
  (Array.isArray(targets) ? targets : [targets]).filter(target => typeof target === "object" && target !== null);

/** The end value of a property given as a number, `"+=n"`, `"-=n"` or `{ value }`; undefined when not numeric */
function endValue(start: number, wanted: unknown): number | undefined {
  const value = typeof wanted === "object" && wanted !== null && "value" in wanted ? wanted.value : wanted;
  if (typeof value === "number") {
    return value;
  }
  const relative = typeof value === "string" ? /^([+-])=(-?\d+(?:\.\d+)?)$/.exec(value) : null;
  return relative ? start + (relative[1] === "+" ? 1 : -1) * Number(relative[2]) : undefined;
}

export function createTimedTweens(now: () => number) {
  const active = new Set<Runner>();

  interface Runner {
    handle: TimedTween;
    /** Move on by the time passed since the last step */
    step(): void;
  }

  /** One tween's clock: `elapsed` counts only the time it was not paused */
  function makeTween(config: Config, counter: boolean, onFinish?: () => void): TimedTween {
    const delay = time(config.delay, 0);
    const duration = time(config.duration, 1000);
    const hold = config.yoyo ? time(config.hold, 0) : 0;
    const repeat = time(config.repeat, 0);
    const repeatDelay = time(config.repeatDelay, 0);
    const loop = time(config.loop, 0);
    const loopDelay = time(config.loopDelay, 0);
    const cycle = duration + (config.yoyo ? hold + duration : 0);
    const once = cycle * (repeat + 1) + repeatDelay * repeat;
    const total =
      repeat < 0 || loop < 0
        ? Number.POSITIVE_INFINITY
        : delay + once * (loop + 1) + loopDelay * loop + time(config.completeDelay, 0);

    const targets = asArray(config.targets);
    const wanted: (readonly [string, unknown])[] = counter
      ? []
      : Object.entries(config.props ?? config).filter(([key]) => !SETTINGS.has(key) && !key.startsWith("on"));
    /** Per target: property, start and end value */
    let moves: { target: any; key: string; from: number; to: number }[] = [];
    let elapsed = 0;
    let last = now();
    let paused = false;
    let started = false;
    let finished = false;
    let repeatsDone = 0;
    let yoyosDone = 0;
    let loopsDone = 0;
    let timeScale = 1;
    let progress = 0;
    const from = time(config.from, 0);
    const to = time(config.to, 1);

    const period = cycle + repeatDelay;
    /** How far through its movement the tween is (0 to 1, back to 0 on a yoyo), `t` ms after its delay */
    const progressAt = (t: number): number => {
      const rest = config.yoyo ? 0 : 1;
      if (t >= total - delay) {
        return rest;
      }
      // An endless repeat makes `once` infinite, and `t % Infinity` is `t`
      const inCycle = (t % (once + loopDelay)) % period;
      if (!(inCycle < cycle) || duration <= 0) {
        return rest;
      }
      if (inCycle <= duration) {
        return inCycle / duration;
      }
      return inCycle <= duration + hold ? 1 : 1 - (inCycle - duration - hold) / duration;
    };

    const apply = () => {
      for (const move of moves) {
        move.target[move.key] = move.from + (move.to - move.from) * progress;
      }
    };

    const end = () => {
      finished = true;
      active.delete(runner);
    };

    const handle: TimedTween = {
      targets,
      get duration() {
        return Number.isFinite(total) ? total : delay + once;
      },
      get elapsed() {
        return elapsed;
      },
      setTimeScale: (scale: number) => {
        timeScale = scale;
        return handle;
      },
      getValue: () =>
        counter ? from + (to - from) * progress : moves.length > 0 ? moves[0].target[moves[0].key] : null,
      isPlaying: () => !finished && !paused,
      pause: () => {
        paused = true;
        return handle;
      },
      resume: () => {
        paused = false;
        last = now();
        return handle;
      },
      play: () => handle.resume(),
      stop: () => {
        if (!finished) {
          end();
          config.onStop?.(handle, targets);
        }
        return handle;
      },
      remove: () => {
        end();
        return handle;
      },
      destroy: () => {
        end();
      },
    };

    const runner: Runner = {
      handle,
      step: () => {
        const at = now();
        if (paused || finished) {
          last = at;
          return;
        }
        elapsed += (at - last) * timeScale;
        last = at;
        if (!started) {
          if (elapsed < delay) {
            return;
          }
          started = true;
          moves = targets.flatMap(target =>
            wanted.flatMap(([key, value]) => {
              const start = (target as any)[key];
              const goal = typeof start === "number" ? endValue(start, value) : undefined;
              return goal === undefined ? [] : [{ target, key, from: start, to: goal }];
            }),
          );
          config.onStart?.(handle, targets);
        }
        const t = Math.min(elapsed, total) - delay;
        // A repeat starts each time a cycle ends, until the last one, which ends the tween
        const cyclesEnded = period > 0 && t >= cycle ? Math.floor((t - cycle) / period) + 1 : 0;
        while (repeatsDone < cyclesEnded && (repeat < 0 || repeatsDone < repeat) && !finished) {
          repeatsDone++;
          config.onRepeat?.(handle, targets[0]);
        }
        // A yoyo turns back once its way out and hold are over, in each repeat; a loop starts the repeats over
        const turnsAt = duration + hold;
        const yoyos =
          config.yoyo && t >= turnsAt
            ? Math.min(Math.floor((t - turnsAt) / period) + 1, repeat < 0 ? Number.POSITIVE_INFINITY : repeat + 1)
            : 0;
        while (yoyosDone < yoyos && !finished) {
          yoyosDone++;
          config.onYoyo?.(handle, targets[0]);
        }
        const loops = Number.isFinite(once) && t >= once ? Math.floor(t / (once + loopDelay)) : 0;
        while (loopsDone < loops && (loop < 0 || loopsDone < loop) && !finished) {
          loopsDone++;
          config.onLoop?.(handle, targets[0]);
        }
        if (finished) {
          return;
        }
        progress = progressAt(t);
        apply();
        config.onUpdate?.(handle, targets[0]);
        if (elapsed >= total && !finished) {
          end();
          config.onComplete?.(handle, targets, ...(config.onCompleteParams ?? []));
          onFinish?.();
        }
      },
    };
    if (config.paused) {
      handle.pause();
    }
    active.add(runner);
    return handle;
  }

  function chain(config: Config): TimedChain {
    const steps: Config[] = config.tweens ?? [];
    let loopsLeft = time(config.loop, 0);
    let stopped = false;
    let paused = !!config.paused;
    let timeScale = 1;
    const startAt = (index: number) => {
      if (stopped) {
        return;
      }
      if (index >= steps.length) {
        if (loopsLeft !== 0) {
          loopsLeft = loopsLeft > 0 ? loopsLeft - 1 : loopsLeft;
          handle.currentTween = makeTween({ targets: [], duration: time(config.loopDelay, 0) }, true, () => startAt(0));
          handle.currentTween.setTimeScale(timeScale);
          return;
        }
        handle.currentTween = undefined;
        config.onComplete?.(handle);
        return;
      }
      const step = steps[index];
      handle.currentTween = makeTween({ targets: config.targets, ...step }, false, () => startAt(index + 1));
      handle.currentTween.setTimeScale(timeScale);
      if (paused) {
        handle.currentTween.pause();
      }
    };
    const handle: TimedChain = {
      targets: asArray(config.targets),
      currentTween: undefined,
      get duration() {
        return handle.currentTween?.duration ?? 0;
      },
      get elapsed() {
        return handle.currentTween?.elapsed ?? 0;
      },
      setTimeScale: (scale: number) => {
        timeScale = scale;
        handle.currentTween?.setTimeScale(scale);
        return handle;
      },
      getValue: () => handle.currentTween?.getValue() ?? null,
      isPlaying: () => !stopped && !paused,
      pause: () => {
        paused = true;
        handle.currentTween?.pause();
        return handle;
      },
      resume: () => {
        paused = false;
        handle.currentTween?.resume();
        return handle;
      },
      play: () => handle.resume(),
      stop: () => {
        stopped = true;
        handle.currentTween?.remove();
        return handle;
      },
      remove: () => handle.stop(),
      destroy: () => {
        handle.stop();
      },
    };
    if (config.delay) {
      handle.currentTween = makeTween({ targets: [], duration: time(config.delay, 0) }, true, () => startAt(0));
      if (paused) {
        handle.currentTween.pause();
      }
    } else {
      startAt(0);
    }
    return handle;
  }

  return {
    add: (config: Config): TimedTween => makeTween(config, false),
    addCounter: (config: Config): TimedTween => makeTween(config, true),
    chain,
    getTweensOf: (target: object): TimedTween[] =>
      [...active].map(runner => runner.handle).filter(tween => tween.targets.includes(target)),
    killTweensOf: (target: object): void => {
      for (const tween of [...active].map(runner => runner.handle)) {
        if (tween.targets.includes(target)) {
          tween.remove();
        }
      }
    },
    /** Move every running tween on to the current time */
    update: (): void => {
      for (const runner of [...active]) {
        if (active.has(runner)) {
          runner.step();
        }
      }
    },
  };
}
