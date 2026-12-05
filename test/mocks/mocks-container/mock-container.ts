import type { MockGameObject } from "#test/mocks/mock-game-object";
import type { MockTextureManager } from "#test/mocks/mock-texture-manager";
import { coerceArray } from "#utils/array";

// TODO: Replace this with a real mock.
type MockMask = { autoUpdate: boolean };

// TODO: Make this implement Phaser.GameObjects.Container
export class MockContainer implements MockGameObject {
  protected x: number;
  protected y: number;
  protected scene;
  protected width: number;
  protected height: number;
  protected visible: boolean;
  private alpha: number;
  private style;
  public frame;
  protected textureManager;
  public list: MockGameObject[] = [];
  public filters = {
    internal: { addMask: (_mask: MockGameObject): MockMask => ({ autoUpdate: true }) },
    external: { addMask: (_mask: MockGameObject): MockMask => ({ autoUpdate: true }) },
  };
  public name: string;
  public active = true;

  constructor(textureManager: MockTextureManager, x: number, y: number) {
    this.x = x;
    this.y = y;
    this.frame = {};
    this.textureManager = textureManager;
  }
  setVisible(visible: boolean): this {
    this.visible = visible;
    return this;
  }

  once(_event, _callback, _source): this {
    return this;
  }

  off(_event, _callback, _source): this {
    return this;
  }

  removeFromDisplayList(): this {
    // same as remove or destroy
    return this;
  }

  removeBetween(startIndex = 0, endIndex = this.list.length, destroyChild = false): this {
    // Removes multiple children across an index range
    this.remove(this.list.slice(startIndex, endIndex), destroyChild);
    return this;
  }

  get length(): number {
    return this.list.length;
  }

  addedToScene() {
    // This callback is invoked when this Game Object is added to a Scene.
  }

  setSize(_width: number, _height: number): this {
    // Sets the size of this Game Object.
    return this;
  }

  setDisplaySize(_width: number, _height: number): this {
    return this;
  }

  setMask(): this {
    /// Sets the mask that this Game Object will use to render with.
    return this;
  }

  enableFilters(): this {
    return this;
  }

  setPositionRelative(_source, _x, _y): this {
    /// Sets the position of this Game Object to be a relative position from the source Game Object.
    return this;
  }

  setInteractive(): this {
    return this;
  }

  /** Called by the challenge screen after changing its text */
  update(): void {}

  setOrigin(x = 0.5, y = x): this {
    this.x = x;
    this.y = y;
    return this;
  }

  setAlpha(alpha = 1): this {
    this.alpha = alpha;
    return this;
  }

  setFrame(_frame, _updateSize?: boolean, _updateOrigin?: boolean): this {
    // Sets the frame this Game Object will use to render with.
    return this;
  }

  /** Kept like real containers' scale, which shrinks the offsets of what they hold */
  public scale = 1;
  public scaleX = 1;
  public scaleY = 1;

  setScale(x = 1, y = x): this {
    this.scaleX = x;
    this.scaleY = y;
    this.scale = x;
    return this;
  }

  setPosition(x = 0, y = x, _z = 0, _w = 0): this {
    this.x = x;
    this.y = y;
    return this;
  }

  setX(x = 0): this {
    this.x = x;
    return this;
  }

  setY(y = 0): this {
    this.y = y;
    return this;
  }

  /** Set by whichever container (real or mock) holds this object, so destroying it can leave that container */
  public parentContainer?: { remove(obj: unknown): unknown } | null;

  destroy() {
    // Like a real game object, a destroyed one no longer sits in its parent
    this.parentContainer?.remove(this);
    this.parentContainer = null;
    this.list = [];
  }

  setShadow(_shadowXpos, _shadowYpos, _shadowColor): this {
    // Sets the shadow settings for this Game Object.
    return this;
  }

  setLineSpacing(_lineSpacing): this {
    // Sets the line spacing value of this Game Object.
    return this;
  }

  setText(_text): this {
    // Sets the text this Game Object will display.
    return this;
  }

  setAngle(_angle): this {
    // Sets the angle of this Game Object.
    return this;
  }

  setShadowOffset(_offsetX, _offsetY): this {
    // Sets the shadow offset values.
    return this;
  }

  setWordWrapWidth(_width) {
    // Sets the width (in pixels) to use for wrapping lines.
  }

  setFontSize(_fontSize): this {
    // Sets the font size of this Game Object.
    return this;
  }
  getBounds() {
    return { width: this.width, height: this.height };
  }

  // Corners the records screens (achievements, run history and info, a save's preview) place their text against
  getTopRight() {
    return { x: 0, y: 0 };
  }

  getBottomRight() {
    return { x: 0, y: 0 };
  }

  getCenter() {
    return { x: 0, y: 0 };
  }

  getBottomCenter() {
    return { x: 0, y: 0 };
  }

  getTopCenter() {
    return { x: 0, y: 0 };
  }

  setColor(_color): this {
    // Sets the tint of this Game Object.
    return this;
  }

  setShadowColor(_color): this {
    // Sets the shadow color.
    return this;
  }

  setTint(_color: this) {
    // Sets the tint of this Game Object.
    return this;
  }

  setStrokeStyle(_thickness, _color): this {
    // Sets the stroke style for the graphics.
    return this;
  }

  setDepth(_depth): this {
    // Sets the depth of this Game Object.\
    return this;
  }

  setTexture(_texture): this {
    // Sets the texture this Game Object will use to render with.\
    return this;
  }

  clearTint(): this {
    // Clears any previously set tint.\
    return this;
  }

  sendToBack(): this {
    // Sends this Game Object to the back of its parent's display list.\
    return this;
  }

  moveTo(_obj): this {
    // Moves this Game Object to the given index in the list.\
    return this;
  }

  moveAbove(_obj): this {
    // Moves this Game Object to be above the given Game Object in the display list.
    return this;
  }

  moveBelow(_obj): this {
    // Moves this Game Object to be below the given Game Object in the display list.
    return this;
  }

  setName(name: string): this {
    this.name = name;
    return this;
  }

  bringToTop(_obj): this {
    // Brings this Game Object to the top of its parents display list.
    return this;
  }

  on(_event, _callback, _source): this {
    return this;
  }

  // Called by a real Phaser container when it lets go of this object, after `off`
  removedFromScene(): void {}

  addToDisplayList(): this {
    return this;
  }

  add(obj: MockGameObject | MockGameObject[]): this {
    return this.addAt(obj, this.list.length);
  }

  removeAll(): this {
    // Removes all Game Objects from this Container.
    this.list = [];
    return this;
  }

  addAt(obj: MockGameObject | MockGameObject[], index = 0): this {
    // Adds a Game Object to this Container at the given index.
    const items = coerceArray(obj);
    for (const item of items) {
      (item as { parentContainer?: unknown }).parentContainer = this;
    }
    this.list.splice(index, 0, ...items);
    return this;
  }

  remove(obj: MockGameObject | MockGameObject[], destroyChild = false): this {
    for (const item of coerceArray(obj)) {
      const index = this.list.indexOf(item);
      if (index !== -1) {
        this.list.splice(index, 1);
        (item as { parentContainer?: unknown }).parentContainer = null;
      }
      if (destroyChild) {
        item.destroy?.();
      }
    }
    return this;
  }

  getIndex(obj) {
    const index = this.list.indexOf(obj);
    return index || -1;
  }

  getAt(index) {
    return this.list[index];
  }

  getAll() {
    return this.list;
  }

  getByName(key: string): MockGameObject | null {
    return this.list.find(v => v.name === key) ?? new MockContainer(this.textureManager, 0, 0);
  }

  disableInteractive(): this {
    return this;
  }

  // biome-ignore lint/complexity/noBannedTypes: This matches the signature of the method it mocks
  each(callback: Function, context?: object, ...args: any[]): this {
    if (context !== undefined) {
      callback = callback.bind(context);
    }
    for (const item of this.list.slice()) {
      callback(item, ...args);
    }
    return this;
  }

  // biome-ignore lint/complexity/noBannedTypes: This matches the signature of the method it mocks
  iterate(callback: Function, context?: object, ...args: any[]): this {
    if (context !== undefined) {
      callback = callback.bind(context);
    }
    for (const item of this.list) {
      callback(item, ...args);
    }
    return this;
  }

  copyPosition(source: { x?: number; y?: number }): this {
    if (source.x !== undefined) {
      this.x = source.x;
    }
    if (source.y !== undefined) {
      this.y = source.y;
    }
    return this;
  }

  setActive(active: boolean): this {
    this.active = active;
    return this;
  }
}
