import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const ICON_SIZE = 11;

export function checkIcon(name, data) {
  const rows = data?.rows;
  const good = Array.isArray(rows) && rows.length === ICON_SIZE
    && rows.every((row) => typeof row === 'string' && row.length === ICON_SIZE && /^[#.]+$/.test(row));
  if (!good) {
    throw new Error(`Icon "${name}" needs "rows": ${ICON_SIZE} lines of ${ICON_SIZE} characters, each "#" (on) or "." (off).`);
  }
  return { name, description: data.description ?? '', rows };
}

export function loadIconsFromFolder(folder) {
  const icons = new Map();
  if (!existsSync(folder)) return icons;
  for (const file of readdirSync(folder).filter((name) => name.endsWith('.json')).sort()) {
    const name = file.slice(0, -'.json'.length);
    let data;
    try {
      data = JSON.parse(readFileSync(join(folder, file), 'utf8'));
    } catch (error) {
      throw new Error(`Icon "${name}" is not valid JSON (${error.message}). Check for a missing comma or bracket in icons/${file}.`);
    }
    icons.set(name, checkIcon(name, data));
  }
  return icons;
}
