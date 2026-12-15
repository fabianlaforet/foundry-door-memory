import {getLevelMemory, remember, centerOf, sameSnapshot} from "./memory.mjs";

const ID = "door-memory";
const SETTINGS = {enabled: "enabled", opacity: "opacity", importFog: "importFog", memory: "memory"};
let memory = {};
let loaded = false;
let layer = null;
const markers = new Map();
let frame = null;
let pendingSave = false;
let saving = false;
let reportedSaveFailure = false;
let reportedRenderFailure = false;
let allowImport = false;

function isPlayer() {
  return !!game.user && !game.user.isGM;
}

function readMemory() {
  if (loaded) return;
  const stored = game.settings.get(ID, SETTINGS.memory);
  memory = stored && typeof stored === "object" && !Array.isArray(stored)
    ? structuredClone(stored) : {};
  loaded = true;
}

// Serialize writes: observations arriving during a save are included in the next write.
function saveMemory() {
  pendingSave = true;
  if (saving) return;
  saving = true;
  queueMicrotask(async () => {
    try {
      while (pendingSave) {
        pendingSave = false;
        await game.settings.set(ID, SETTINGS.memory, structuredClone(memory));
        reportedSaveFailure = false;
      }
    } catch (error) {
      if (!reportedSaveFailure) console.warn(ID + " | Could not save door memory", error);
      reportedSaveFailure = true;
    } finally {
      saving = false;
    }
  });
}

function removeMarker(id) {
  const marker = markers.get(id);
  if (!marker) return;
  markers.delete(id);
  if (!marker.graphic.destroyed) marker.graphic.destroy();
}

function clearMarkers() {
  for (const id of markers.keys()) removeMarker(id);
  if (layer && !layer.destroyed) layer.destroy({children: true});
  layer = null;
}

function ensureLayer() {
  const parent = canvas.controls;
  if (!parent || parent.destroyed) return false;
  if (layer && !layer.destroyed && layer.parent === parent) return true;
  clearMarkers();
  layer = new PIXI.Container();
  layer.name = ID;
  layer.eventMode = "none";
  layer.interactiveChildren = false;
  parent.addChild(layer);
  return true;
}

// Draw an original, neutral memory icon. Locked and closed doors are intentionally
// indistinguishable; a fog-only import has an unknown state.
function makeGraphic(size, state) {
  const g = new PIXI.Graphics();
  const r = size / 2;
  const stroke = Math.max(1.5, size * 0.055);
  const outline = 0xc3cbd3;
  const bg = 0x202830;
  // V14 uses PIXI's Graphics API; support both classic and newer method forms.
  const classic = typeof g.beginFill === "function" && typeof g.lineStyle === "function";
  function rounded(x, y, w, h, radius, fill, line) {
    if (classic) {
      g.lineStyle(stroke, line);
      g.beginFill(fill);
      g.drawRoundedRect(x, y, w, h, radius);
      g.endFill();
    } else {
      g.roundRect(x, y, w, h, radius).fill(fill).stroke({color: line, width: stroke});
    }
  }
  function polyline(points, color, width = stroke) {
    if (classic) g.lineStyle(width, color);
    g.moveTo(...points[0]);
    for (const p of points.slice(1)) g.lineTo(...p);
    if (!classic) g.stroke({color, width});
  }
  function dot(x, y, radius, color) {
    if (classic) {
      g.lineStyle(0);
      g.beginFill(color);
      g.drawCircle(x, y, radius);
      g.endFill();
    } else g.circle(x, y, radius).fill(color);
  }
  rounded(-r, -r, size, size, size * 0.18, bg, outline);
  const l = -size * 0.24, t = -size * 0.30, rr = size * 0.24, b = size * 0.30;
  polyline([[l,b],[l,t],[rr,t],[rr,b]], outline);
  if (state === "open") {
    polyline([[l,t],[size * 0.07,t + size * 0.10],[size * 0.07,b + size * 0.09],[l,b],[l,t]], outline);
    dot(-size * 0.01, 0, stroke, outline);
  } else if (state === "closed") {
    polyline([[l,b],[rr,b]], outline);
    dot(size * 0.13, 0, stroke, outline);
  } else {
    polyline([[l,b],[rr,b]], outline);
    polyline([[-size*.07,-size*.10],[-size*.05,-size*.17],[size*.05,-size*.17],[size*.09,-size*.10],[0,0],[0,size*.05]], outline, stroke * 0.90);
    dot(0, size*.15, stroke, outline);
  }
  g.eventMode = "none";
  return g;
}

function showMarker(id, snapshot, size, opacity) {
  let marker = markers.get(id);
  if (!marker || marker.graphic.destroyed || marker.size !== size || !sameSnapshot(marker.snapshot, snapshot)) {
    removeMarker(id);
    const graphic = makeGraphic(size, snapshot.state);
    graphic.position.set(snapshot.x, snapshot.y);
    layer.addChild(graphic);
    marker = {graphic, size, snapshot: {...snapshot}};
    markers.set(id, marker);
  }
  marker.graphic.alpha = opacity;
}

function normalDoor(wall) {
  return wall?.document?.door === CONST.WALL_DOOR_TYPES.DOOR;
}

function observe(wall) {
  // Do not infer direct sight from the fog. Ask the same control used by Foundry.
  const control = wall.doorControl;
  return !!control && !control.destroyed && control.visible !== false && control.isVisible === true;
}

function currentContext() {
  const sceneId = canvas.scene?.id;
  const levelId = canvas.level?.id;
  if (!sceneId || !levelId) return null;
  return {sceneId, levelId, reset: canvas.scene.fog?.reset ?? null};
}

function refresh() {
  if (!isPlayer() || !canvas.ready || !canvas.scene) {
    clearMarkers();
    return;
  }
  readMemory();
  const context = currentContext();
  if (!context) { clearMarkers(); return; }
  const {sceneId, levelId, reset} = context;
  const oldScene = memory[sceneId];
  const resetChanged = !!oldScene && oldScene.reset !== reset;
  const level = getLevelMemory(memory, sceneId, levelId, reset);
  const doors = level.doors;
  let changed = resetChanged;

  const enabled = game.settings.get(ID, SETTINGS.enabled);
  const opacity = Math.max(0.1, Math.min(1, Number(game.settings.get(ID, SETTINGS.opacity)) || 0.7));
  const size = Math.max(22, Math.min(60, Math.round((canvas.grid?.size || 100) * 0.38)));

  // WallsLayer.doors is scoped to the current canvas; never inspect other levels.
  const currentWalls = canvas.walls?.doors;
  if (!Array.isArray(currentWalls)) { clearMarkers(); return; }
  const normalIds = new Set();
  const visibleIds = new Set();

  const importFog = allowImport && game.settings.get(ID, SETTINGS.importFog)
    && !level.imported && canvas.fog?.fogExploration && typeof canvas.fog.isPointExplored === "function";
  allowImport = false;
  if (importFog) { level.imported = true; changed = true; }

  for (const wall of currentWalls) {
    if (!normalDoor(wall)) continue; // Secret doors are never remembered.
    const id = wall.document.id;
    if (!id) continue;
    normalIds.add(id);
    if (observe(wall)) {
      visibleIds.add(id);
      const point = wall.doorControl.center;
      const state = wall.document.ds === CONST.WALL_DOOR_STATES.OPEN ? "open" : "closed";
      changed = remember(doors, id, point, state) || changed;
    } else if (importFog && !doors[id] && wall.doorControl) {
      // Existing fog only offers an approximate position, never a saved state.
      const point = centerOf(wall.document.c);
      if (point && canvas.fog.isPointExplored(point)) changed = remember(doors, id, point, "unknown") || changed;
    }
  }

  // Removed doors and doors reclassified as secret are no longer displayed.
  // Never update a remembered location or state based on an unseen door.
  for (const id of Object.keys(doors)) {
    if (!normalIds.has(id)) { delete doors[id]; changed = true; }
  }
  if (changed) saveMemory();

  if (!enabled || !ensureLayer()) { clearMarkers(); return; }

  const wanted = new Set();
  for (const [id, snapshot] of Object.entries(doors)) {
    if (visibleIds.has(id) || !normalIds.has(id)) continue;
    if (!Number.isFinite(snapshot?.x) || !Number.isFinite(snapshot?.y)) continue;
    wanted.add(id);
    showMarker(id, snapshot, size, opacity);
  }
  for (const id of markers.keys()) if (!wanted.has(id)) removeMarker(id);
}

function schedule() {
  if (frame !== null) return;
  frame = requestAnimationFrame(() => {
    frame = null;
    try {
      refresh();
      reportedRenderFailure = false;
    } catch (error) {
      try { clearMarkers(); } catch (_) { /* fail closed */ }
      if (!reportedRenderFailure) console.error(ID + " | Could not refresh remembered doors", error);
      reportedRenderFailure = true;
    }
  });
}

Hooks.once("init", () => {
  game.settings.register(ID, SETTINGS.enabled, {
    name: "DOORMEMORY.Enabled.Name", hint: "DOORMEMORY.Enabled.Hint",
    scope: "user", config: true, type: Boolean, default: true, onChange: schedule
  });
  game.settings.register(ID, SETTINGS.opacity, {
    name: "DOORMEMORY.Opacity.Name", hint: "DOORMEMORY.Opacity.Hint",
    scope: "user", config: true, type: Number, default: 0.7,
    range: {min: 0.1, max: 1, step: 0.05}, onChange: schedule
  });
  game.settings.register(ID, SETTINGS.importFog, {
    name: "DOORMEMORY.Import.Name", hint: "DOORMEMORY.Import.Hint",
    scope: "world", config: true, type: Boolean, default: false,
    onChange: () => { allowImport = true; schedule(); }
  });
  game.settings.register(ID, SETTINGS.memory, {
    name: "Door memory data", scope: "user", config: false, type: Object, default: {}
  });
});

Hooks.on("canvasReady", () => { allowImport = true; schedule(); });
Hooks.on("visibilityRefresh", schedule);
Hooks.on("sightRefresh", schedule);
Hooks.on("refreshWall", schedule);
Hooks.on("drawWall", schedule);
Hooks.on("createWall", schedule);
Hooks.on("updateWall", schedule);
Hooks.on("deleteWall", schedule);
Hooks.on("controlToken", schedule);
Hooks.on("updateScene", schedule);
Hooks.on("canvasTearDown", () => {
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
  allowImport = false;
  clearMarkers();
});
