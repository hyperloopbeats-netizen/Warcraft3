import { GRID_SIZE } from '../constants';
import { Tile, Coordinates, TerrainType, ResourceType, StructureType } from '../types';

interface Node {
  x: number;
  y: number;
  f: number;
  g: number;
  h: number;
  parent?: Node;
}

export const toAxial = (col: number, row: number) => {
  const q = col - (row - (row & 1)) / 2;
  const r = row;
  return { q, r };
};

export const axialToOffset = (q: number, r: number): Coordinates => {
  const col = q + (r - (r & 1)) / 2;
  return { x: col, y: r };
};

// Rotate axial vector (q, r) clockwise by `steps` * 60 degrees (0..5)
export const rotateAxial = (q: number, r: number, steps: number): { q: number; r: number } => {
  let cq = q;
  let cr = r;
  let cs = -q - r;
  const norm = ((steps % 6) + 6) % 6;
  for (let i = 0; i < norm; i++) {
    const nq = -cr;
    const nr = -cs;
    const ns = -cq;
    cq = nq;
    cr = nr;
    cs = ns;
  }
  return { q: cq, r: cr };
};

// Map delta (dx, dy) in offset/world space to discrete hex direction index 0..5 (0 = East)
export const getHexDirectionIndex = (dx: number, dy: number): number => {
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return 0;
  const angle = Math.atan2(dy, dx); // radians (-PI..PI), 0 = East, +PI/2 = South
  const deg = ((angle * 180) / Math.PI + 360) % 360;
  // 0°=E (0), 60°=SE (1), 120°=SW (2), 180°=W (3), 240°=NW (4), 300°=NE (5)
  return Math.round(deg / 60) % 6;
};

export const hexDistance = (a: Coordinates, b: Coordinates) => {
  const ac = toAxial(a.x, a.y);
  const bc = toAxial(b.x, b.y);
  return (
    (Math.abs(ac.q - bc.q) +
      Math.abs(ac.q + ac.r - bc.q - bc.r) +
      Math.abs(ac.r - bc.r)) /
    2
  );
};

// Get Hex Neighbors (Odd-R Offset)
export const getHexNeighbors = (x: number, y: number): Coordinates[] => {
  const neighbors: Coordinates[] = [];
  if (y % 2 === 0) {
    neighbors.push({ x: x + 1, y });
    neighbors.push({ x: x - 1, y });
    neighbors.push({ x, y: y - 1 });
    neighbors.push({ x: x - 1, y: y - 1 });
    neighbors.push({ x, y: y + 1 });
    neighbors.push({ x: x - 1, y: y + 1 });
  } else {
    neighbors.push({ x: x + 1, y });
    neighbors.push({ x: x - 1, y });
    neighbors.push({ x: x + 1, y: y - 1 });
    neighbors.push({ x, y: y - 1 });
    neighbors.push({ x: x + 1, y: y + 1 });
    neighbors.push({ x, y: y + 1 });
  }
  return neighbors;
};

/**
 * Returns the 6 hex neighbors ordered strictly to match canvas `drawHexPath` edges 0..5
 * (vertices at 30° + 60° * i):
 * 0: SE (60°), 1: SW (120°), 2: W (180°), 3: NW (240°), 4: NE (300°), 5: E (0°)
 */
export const getHexEdgeNeighbors = (
  x: number,
  y: number
): { x: number; y: number; edge: number }[] => {
  if (y % 2 === 0) {
    return [
      { x, y: y + 1, edge: 0 }, // SE
      { x: x - 1, y: y + 1, edge: 1 }, // SW
      { x: x - 1, y, edge: 2 }, // W
      { x: x - 1, y: y - 1, edge: 3 }, // NW
      { x, y: y - 1, edge: 4 }, // NE
      { x: x + 1, y, edge: 5 }, // E
    ];
  }
  return [
    { x: x + 1, y: y + 1, edge: 0 }, // SE
    { x, y: y + 1, edge: 1 }, // SW
    { x: x - 1, y, edge: 2 }, // W
    { x, y: y - 1, edge: 3 }, // NW
    { x: x + 1, y: y - 1, edge: 4 }, // NE
    { x: x + 1, y, edge: 5 }, // E
  ];
};

export const findPath = (
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  tiles: Tile[],
  canCrossVoid: boolean = false,
  ownerId: number = 0,
  gateLockdown: boolean = false
): Coordinates[] => {
  if (
    startX < 0 ||
    startX >= GRID_SIZE ||
    startY < 0 ||
    startY >= GRID_SIZE ||
    endX < 0 ||
    endX >= GRID_SIZE ||
    endY < 0 ||
    endY >= GRID_SIZE
  ) {
    return [];
  }

  if (startX === endX && startY === endY) {
    return [{ x: endX, y: endY }];
  }

  const startNode: Node = { x: startX, y: startY, f: 0, g: 0, h: 0 };
  const openList: Node[] = [startNode];
  const closedList = new Uint8Array(GRID_SIZE * GRID_SIZE);

  let iterations = 0;
  const MAX_ITERATIONS = 1600;

  while (openList.length > 0 && iterations < MAX_ITERATIONS) {
    iterations++;
    let lowInd = 0;
    for (let i = 1; i < openList.length; i++) {
      if (openList[i].f < openList[lowInd].f) {
        lowInd = i;
      }
    }
    const currentNode = openList[lowInd];

    if (currentNode.x === endX && currentNode.y === endY) {
      const path: Coordinates[] = [];
      let curr: Node | undefined = currentNode;
      while (curr) {
        path.push({ x: curr.x, y: curr.y });
        curr = curr.parent;
      }
      path.reverse();
      if (path.length > 1) path.shift(); // skip current tile
      return path;
    }

    openList.splice(lowInd, 1);
    closedList[currentNode.y * GRID_SIZE + currentNode.x] = 1;

    const neighbors = getHexNeighbors(currentNode.x, currentNode.y);

    for (const n of neighbors) {
      if (n.x < 0 || n.x >= GRID_SIZE || n.y < 0 || n.y >= GRID_SIZE) continue;
      const tileIndex = n.y * GRID_SIZE + n.x;
      if (closedList[tileIndex]) continue;

      const tile = tiles[tileIndex];
      const currentTile = tiles[currentNode.y * GRID_SIZE + currentNode.x];
      if (!tile || !currentTile) continue;

      let cost = 1;

      // Deep Void ocean is impassable unless unit can ford/cross
      if (tile.terrain === TerrainType.VOID) {
        if (!canCrossVoid && !(n.x === endX && n.y === endY)) {
          continue;
        }
        cost = 4;
      }

      // Shallow river fords slow movement slightly
      if (tile.terrain === TerrainType.WATER) {
        cost = 1.8;
      }

      // Mountains/ore outcrops are slower to climb, but ALWAYS reachable if they have resources or are the target
      if (tile.terrain === TerrainType.MOUNTAIN) {
        if (tile.resourceType === ResourceType.NONE && tile.z >= 4 && !(n.x === endX && n.y === endY)) {
          cost = 3;
        } else {
          cost = 1.6;
        }
      }

      // Mini-city road network affinity for friendly citizens & troops
      if (
        ownerId !== 0 &&
        tile.ownerId === ownerId &&
        (tile.roadEdgeMask || 0) > 0 &&
        tile.terrain !== TerrainType.WATER &&
        tile.terrain !== TerrainType.MOUNTAIN
      ) {
        cost = 0.62;
      }

      // Enemy Linked Stone Walls & Settlement Perimeter Defenses act as chokepoint barriers
      if (
        ownerId !== 0 &&
        tile.ownerId !== 0 &&
        tile.ownerId !== ownerId &&
        !(n.x === endX && n.y === endY)
      ) {
        if (tile.structureType === StructureType.STONE_WALL && (tile.wallLinkMask || 0) > 0) {
          cost += 42;
        } else if (
          tile.structureType === StructureType.STONE_WALL ||
          ((tile.perimeterDefenseLevel || 0) >= 3 && (tile.perimeterHealth || 0) > 0)
        ) {
          cost += 34;
        } else if (gateLockdown && (tile.gateEdgeMask || 0) > 0 && (tile.perimeterHealth || 0) > 0) {
          cost += 28;
        } else if ((tile.perimeterDefenseLevel || 0) === 2 && (tile.perimeterHealth || 0) > 0) {
          cost += 22;
        } else if ((tile.perimeterDefenseLevel || 0) === 1 && (tile.perimeterHealth || 0) > 0) {
          cost += 7;
        } else if (!canCrossVoid) {
          cost += 2;
        }
      }

      const elevationDiff = Math.abs(tile.z - currentTile.z);
      if (elevationDiff > 1) cost += 0.5;

      const gScore = currentNode.g + cost;
      const existingNode = openList.find((node) => node.x === n.x && node.y === n.y);

      if (!existingNode) {
        const h = hexDistance({ x: n.x, y: n.y }, { x: endX, y: endY });
        openList.push({
          x: n.x,
          y: n.y,
          f: gScore + h,
          g: gScore,
          h,
          parent: currentNode,
        });
      } else if (gScore < existingNode.g) {
        existingNode.g = gScore;
        existingNode.f = gScore + existingNode.h;
        existingNode.parent = currentNode;
      }
    }
  }

  return [];
};
