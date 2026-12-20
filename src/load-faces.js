import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const SCREEN_WIDTH = 128;
export const SCREEN_HEIGHT = 64;
const DEFAULT_FRAME_MS = 1000;
const SHORTEST_FRAME_MS = 50;

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

export function drawShapesAsPixels(shapes) {
  const pixels = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT);
  for (const shape of shapes) {
    const [x, y, width, height] = shape.rect;
    const radius = Math.min(shape.round ?? 0, width / 2, height / 2);
    const value = shape.erase ? 0 : 1;
    const top = Math.max(0, Math.floor(y));
    const bottom = Math.min(SCREEN_HEIGHT, Math.ceil(y + height));
    const left = Math.max(0, Math.floor(x));
    const right = Math.min(SCREEN_WIDTH, Math.ceil(x + width));
    for (let py = top; py < bottom; py++) {
      for (let px = left; px < right; px++) {
        const centreX = px + 0.5;
        const centreY = py + 0.5;
        const nearestX = clamp(centreX, x + radius, x + width - radius);
        const nearestY = clamp(centreY, y + radius, y + height - radius);
        const distance = (centreX - nearestX) ** 2 + (centreY - nearestY) ** 2;
        if (distance <= radius ** 2) pixels[py * SCREEN_WIDTH + px] = value;
      }
    }
  }
  return pixels;
}

export function packPixelsIntoBytes(pixels) {
  const bytes = new Uint8Array((SCREEN_WIDTH * SCREEN_HEIGHT) / 8);
  for (let i = 0; i < pixels.length; i++) {
    if (pixels[i]) bytes[i >> 3] |= 0x80 >> (i & 7);
  }
  return bytes;
}

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

export function checkAndPrepareFace(name, data) {
  const where = `Face "${name}"`;
  if (!data || !Array.isArray(data.frames) || data.frames.length === 0) {
    throw new Error(`${where} needs at least one frame. Add: "frames": [{ "shapes": [...] }]`);
  }
  const frames = data.frames.map((frame, index) => {
    if (!Array.isArray(frame.shapes)) {
      throw new Error(`${where}, frame ${index + 1}: "shapes" must be a list.`);
    }
    for (const shape of frame.shapes) {
      if (!Array.isArray(shape.rect) || shape.rect.length !== 4 || !shape.rect.every(isNumber)) {
        throw new Error(`${where}, frame ${index + 1}: "rect" must be four numbers: [x, y, width, height].`);
      }
    }
    const pixels = drawShapesAsPixels(frame.shapes);
    return { ms: isNumber(frame.ms) ? Math.max(SHORTEST_FRAME_MS, frame.ms) : DEFAULT_FRAME_MS, pixels, bytes: packPixelsIntoBytes(pixels) };
  });
  return { name, description: data.description ?? '', frames };
}

export function loadFacesFromFolder(folder) {
  const faces = new Map();
  for (const file of readdirSync(folder).filter((name) => name.endsWith('.json')).sort()) {
    const name = file.slice(0, -'.json'.length);
    let data;
    try {
      data = JSON.parse(readFileSync(join(folder, file), 'utf8'));
    } catch (error) {
      throw new Error(`Face "${name}" is not valid JSON (${error.message}). Check for a missing comma or bracket in ${join(folder, file)}.`);
    }
    faces.set(name, checkAndPrepareFace(name, data));
  }
  return faces;
}

export const DEFAULT_FACE_PACK = 'default';

export function listFacePacks(facesFolder) {
  return readdirSync(facesFolder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

export function loadFacePack(facesFolder, packName = DEFAULT_FACE_PACK) {
  const packFolder = join(facesFolder, packName);
  if (!listFacePacks(facesFolder).includes(packName)) {
    throw new Error(`There is no face pack called "${packName}" (no folder faces/${packName}). Packs you have: ${listFacePacks(facesFolder).join(', ')}.`);
  }
  const defaultFaces = loadFacesFromFolder(join(facesFolder, DEFAULT_FACE_PACK));
  if (packName === DEFAULT_FACE_PACK) return defaultFaces;
  return new Map([...defaultFaces, ...loadFacesFromFolder(packFolder)]);
}
