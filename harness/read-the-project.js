// Small helpers the harness rules share. Every rule looks at the project
// through these, so a rule can be pointed at any copy of the project.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';

export const CORE_FOLDERS = ['src', 'bin'];

// Every way to bring in another file: a line that starts with import or export and names one, import('...') and require('...').
// A sentence in a message that happens to say: from "somewhere" is not one of them.
const IMPORT = /(?:^\s*(?:import|export)\b[^'"`]*?\bfrom\s+|^\s*import\s+|\bimport\s*\(\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;

/** The .js files in the core, in its folders and the folders inside them, as { path, lines } with path relative to the project. */
export function readCoreFiles(root) {
  return CORE_FOLDERS.flatMap((folder) => readdirSync(join(root, folder), { recursive: true }).map(String)
    .filter((name) => name.endsWith('.js'))
    .sort()
    .map((name) => {
      const path = `${folder}/${name.replaceAll('\\', '/')}`;
      return { path, lines: readFileSync(join(root, path), 'utf8').split('\n') };
    }));
}

/** Every file a core file brings in, as { line, target, inProject }: inProject is the path it names in the project, like src/store.js, or null for one that is not a relative path. */
export function findImports(file) {
  return file.lines.flatMap((text, index) => [...text.matchAll(IMPORT)].map(([, target]) => ({
    line: index + 1,
    target,
    inProject: target.startsWith('.') ? posix.normalize(posix.join(posix.dirname(file.path), target)) : null,
  })));
}

/** Read a JSON file. Returns { data } or { error } with a plain-words message. */
export function readJson(root, path) {
  if (!existsSync(join(root, path))) return { error: `${path} is missing.` };
  try {
    return { data: JSON.parse(readFileSync(join(root, path), 'utf8')) };
  } catch (error) {
    return { error: `${path} is not valid JSON (${error.message}). Look for a missing comma or bracket.` };
  }
}

/** The folders directly inside a folder of the project. */
export function listFolders(root, path) {
  if (!existsSync(join(root, path))) return [];
  return readdirSync(join(root, path), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

/** Load one of the project's own files as code, so rules reuse its checks. */
export function importFromProject(root, path) {
  return import(pathToFileURL(join(root, path)).href);
}
