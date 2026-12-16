import {test} from "node:test";
import assert from "node:assert/strict";
import {getLevelMemory, remember, centerOf} from "../scripts/memory.mjs";

test("memory is separated by scene and level and reset with fog reset timestamp", () => {
  const data = {};
  const level = getLevelMemory(data, "scene1", "level1", null);
  assert(remember(level.doors, "door", {x: 100, y: 200}, "open"));
  assert(!remember(level.doors, "door", {x: 100, y: 200}, "open"));
  assert.deepEqual(getLevelMemory(data, "scene1", "level2", null).doors, {});
  assert.deepEqual(getLevelMemory(data, "scene2", "level1", null).doors, {});
  assert.deepEqual(getLevelMemory(data, "scene1", "level1", 123).doors, {});
  assert.deepEqual(getLevelMemory(data, "scene1", "level2", 123).doors, {});
  assert.deepEqual(centerOf([10,20,30,40]), {x:20,y:30});
  assert.equal(centerOf([NaN,0,10,20]), null);
});

test("mock Foundry V14 hooks: visibility, hidden states, persistence, levels and fog import", async () => {
  const hooks = new Map(), settings = new Map(), values = new Map();
  let callbacks = new Map(), frameId = 0, saveCount = 0;
  globalThis.Hooks = {
    once: (name, f) => (hooks.set(name, [...(hooks.get(name)||[]), f])),
    on: (name, f) => (hooks.set(name, [...(hooks.get(name)||[]), f]))
  };
  const emit = name => hooks.get(name)?.forEach(f => f());
  globalThis.requestAnimationFrame = f => { callbacks.set(++frameId,f); return frameId; };
  globalThis.cancelAnimationFrame = id => callbacks.delete(id);
  async function step() {
    const current = callbacks; callbacks = new Map();
    for (const f of current.values()) f();
    await new Promise(resolve => setImmediate(resolve));
  }
  class Container {
    constructor() { this.children = []; this.position = {set: (x,y) => {this.x=x;this.y=y;}}; }
    addChild(c) { this.children.push(c); c.parent=this; }
    destroy(options) {
      this.destroyed = true;
      if (options?.children) for (const c of [...this.children]) c.destroy();
      if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this);
    }
  }
  class Graphics extends Container {
    beginFill() {} lineStyle() {} drawRoundedRect() {} endFill() {} moveTo() {} lineTo() {} drawCircle() {}
  }
  globalThis.PIXI = {Container, Graphics};
  globalThis.CONST = {WALL_DOOR_TYPES:{DOOR:1, SECRET:2}, WALL_DOOR_STATES:{OPEN:1, CLOSED:0, LOCKED:2}};
  globalThis.game = {
    user: {isGM:false}, settings:{
      register: (_, k, opt) => {settings.set(k,opt);values.set(k,opt.default);},
      get: (_, k) => values.get(k),
      set: async (_,k,v) => {values.set(k,structuredClone(v));saveCount++;}
    }
  };
  const door = (id, x, type=1, visible=false, initial=0) => {
    let state = initial;
    const c = {visible, isVisible:visible, center:{x,y:50}};
    const doc = {id, door:type, c:[x,0,x,100]};
    Object.defineProperty(doc,"ds",{
      get() { if (!c.isVisible) throw new Error("Unseen door state was read"); return state; },
      set(v) {state=v;}
    });
    return {document:doc,doorControl:c};
  };
  const seen = door("seen",50,1,true,1);
  const other = door("other",150);
  const secret = door("secret",250,2,true,1);
  globalThis.canvas = {
    ready:true, scene:{id:"scene",fog:{reset:null}}, level:{id:"floor1"},
    grid:{size:100}, walls:{doors:[seen,other,secret]}, controls:new Container(),
    fog:{fogExploration:true,isPointExplored:() => true}
  };
  const ghosts = () => canvas.controls.children[0]?.children ?? [];
  const stored = () => values.get("memory")?.scene?.levels?.floor1?.doors;
  const sight = (w,v) => w.doorControl.visible = w.doorControl.isVisible = v;
  await import("../scripts/door-memory.mjs");
  emit("init"); emit("canvasReady"); await step();
  assert.equal(settings.get("memory").scope,"user");
  assert.deepEqual(stored(), {seen:{x:50,y:50,state:"open"}});
  assert.equal(ghosts().length,0);
  assert.equal(saveCount,1);

  sight(seen,false);
  seen.document.ds = 0;
  seen.doorControl.center.x = 75;
  emit("visibilityRefresh"); await step();
  assert.equal(ghosts().length,1);
  assert.equal(ghosts()[0].eventMode,"none");
  assert.equal(ghosts()[0].x,50);
  assert.equal(stored().seen.state,"open");
  assert.equal(saveCount,1);

  sight(seen,true);
  emit("sightRefresh"); await step();
  assert.equal(ghosts().length,0);
  assert.deepEqual(stored().seen,{x:75,y:50,state:"closed"});
  sight(seen,false); emit("visibilityRefresh"); await step();
  seen.document.door=2; emit("updateWall"); await step();
  assert.equal(ghosts().length,0);
  assert.deepEqual(stored(),{});
  seen.document.door=1; emit("updateWall"); await step();
  assert.equal(ghosts().length,0);

  values.set("importFog",true);
  settings.get("importFog").onChange(); await step();
  assert.deepEqual(stored().seen,{x:50,y:50,state:"unknown"});
  assert.equal(stored().other.state,"unknown");
  assert.equal(stored().secret,undefined);
  assert.equal(ghosts().length,2);

  canvas.level={id:"floor2"}; canvas.walls.doors=[];
  emit("canvasTearDown"); emit("canvasReady"); await step();
  assert.equal(ghosts().length,0);
  canvas.level={id:"floor1"}; canvas.walls.doors=[seen,other,secret];
  emit("canvasTearDown"); emit("canvasReady"); await step();
  assert.equal(ghosts().length,2);

  values.set("importFog",false); settings.get("importFog").onChange(); await step();
  canvas.scene.fog.reset=999; emit("updateScene"); await step();
  assert.equal(ghosts().length,0);
  assert.deepEqual(stored(),{});

  sight(seen,true); emit("visibilityRefresh"); await step();
  sight(seen,false); emit("visibilityRefresh"); await step();
  assert.equal(ghosts().length,1);
  values.set("enabled",false); settings.get("enabled").onChange(); await step();
  assert.equal(ghosts().length,0);
  values.set("enabled",true); settings.get("enabled").onChange(); await step();
  assert.equal(ghosts().length,1);

  canvas.walls.doors = [other,secret]; emit("deleteWall"); await step();
  assert.equal(ghosts().length,0);
  assert.deepEqual(stored(),{});
  game.user.isGM=true; emit("canvasReady"); await step();
  assert.equal(ghosts().length,0);
});
