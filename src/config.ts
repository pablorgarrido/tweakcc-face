import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { TweakccConfig } from './types';
import { debug, expandTilde } from './utils';

// The config directory is the same one tweakcc uses, so a backup of the Claude
// Code binary taken by tweakcc (or by an older tweakcc-face) keeps working.
// Priority:
// 1. TWEAKCC_CONFIG_DIR
// 2. ~/.tweakcc, when it exists
// 3. ~/.claude/tweakcc, when it exists
// 4. $XDG_CONFIG_HOME/tweakcc
// 5. ~/.tweakcc
export const getConfigDir = (): string => {
  const explicit = process.env.TWEAKCC_CONFIG_DIR?.trim();
  if (explicit) return expandTilde(explicit);

  const defaultDir = path.join(os.homedir(), '.tweakcc');
  const claudeDir = path.join(os.homedir(), '.claude', 'tweakcc');
  if (fsSync.existsSync(defaultDir)) return defaultDir;
  if (fsSync.existsSync(claudeDir)) return claudeDir;
  if (process.env.XDG_CONFIG_HOME) {
    return path.join(process.env.XDG_CONFIG_HOME, 'tweakcc');
  }
  return defaultDir;
};

export const CONFIG_DIR = getConfigDir();
export const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');
export const CLIJS_BACKUP_FILE = path.join(CONFIG_DIR, 'cli.js.backup');
export const NATIVE_BINARY_BACKUP_FILE = path.join(
  CONFIG_DIR,
  'native-binary.backup'
);

export const ensureConfigDir = async (): Promise<void> => {
  await fs.mkdir(CONFIG_DIR, { recursive: true });
};

const createDefaultConfig = (): TweakccConfig => ({
  ccVersion: '',
  ccInstallationPath: null,
  changesApplied: false,
});

/**
 * Reads config.json. Keys this tool does not know (a full tweakcc config
 * shares the file) are kept as they are and written back untouched.
 */
export const readConfigFile = async (): Promise<TweakccConfig> => {
  try {
    debug(`Reading config at ${CONFIG_FILE}`);
    const raw = JSON.parse(await fs.readFile(CONFIG_FILE, 'utf8')) as Record<
      string,
      unknown
    > & { ccInstallationDir?: string };
    const config: TweakccConfig = { ...createDefaultConfig(), ...raw };
    if (!config.ccInstallationPath && raw.ccInstallationDir) {
      config.ccInstallationPath = path.join(raw.ccInstallationDir, 'cli.js');
    }
    return config;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return createDefaultConfig();
    }
    if (error instanceof SyntaxError) {
      // A corrupt config.json must not brick every run: move it aside, keep it
      // recoverable, and carry on with defaults.
      const corruptPath = `${CONFIG_FILE}.corrupt-${Date.now()}`;
      try {
        await fs.rename(CONFIG_FILE, corruptPath);
        console.error(
          `tweakcc-face: ${CONFIG_FILE} was not valid JSON — moved it to ${corruptPath}.`
        );
      } catch {
        console.error(`tweakcc-face: ${CONFIG_FILE} was not valid JSON.`);
      }
      return createDefaultConfig();
    }
    throw error;
  }
};

/** Re-reads config.json, applies `updateFn` and writes it back atomically. */
export const updateConfigFile = async (
  updateFn: (config: TweakccConfig) => void
): Promise<TweakccConfig> => {
  const config = await readConfigFile();
  updateFn(config);
  config.lastModified = new Date().toISOString();
  await ensureConfigDir();
  const tmpFile = `${CONFIG_FILE}.tmp-${process.pid}`;
  try {
    await fs.writeFile(tmpFile, JSON.stringify(config, null, 2));
    await fs.rename(tmpFile, CONFIG_FILE);
  } catch (error) {
    await fs.rm(tmpFile, { force: true });
    throw error;
  }
  return config;
};
