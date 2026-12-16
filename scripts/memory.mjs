// Pure data helpers. No Foundry or PIXI dependencies.
export function getLevelMemory(memory, sceneId, levelId, reset) {
  let scene = memory[sceneId];
  if (!scene || scene.reset !== reset || !scene.levels) {
    scene = memory[sceneId] = {reset, levels: {}};
  }
  return scene.levels[levelId] ??= {doors: {}, imported: false};
}

export function sameSnapshot(a, b) {
  return !!a && !!b && a.x === b.x && a.y === b.y && a.state === b.state;
}

export function remember(doors, id, point, state) {
  if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return false;
  const snapshot = {x: point.x, y: point.y, state};
  if (sameSnapshot(doors[id], snapshot)) return false;
  doors[id] = snapshot;
  return true;
}

export function centerOf(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length !== 4
      || !coordinates.every(Number.isFinite)) return null;
  const [x0, y0, x1, y1] = coordinates;
  return {x: (x0 + x1) / 2, y: (y0 + y1) / 2};
}
