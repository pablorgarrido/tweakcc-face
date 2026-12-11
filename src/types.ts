export type FaceId = 'copilot' | 'original';

export type TargetId = 'claude' | 'antigravity' | 'all';

/**
 * config.json. Only the keys below are read; any other key (a full tweakcc
 * config shares the file) is preserved when the file is rewritten.
 */
export interface TweakccConfig {
  ccVersion: string;
  ccInstallationPath?: string | null;
  changesApplied: boolean;
  lastModified?: string;
  [key: string]: unknown;
}

export type InstallationKind = 'npm-based' | 'native-binary';

export type InstallationSource =
  | 'env-var' // TWEAKCC_CC_INSTALLATION_PATH
  | 'config' // ccInstallationPath in config.json
  | 'path' // `claude` found via PATH
  | 'search-paths'; // Found via hardcoded search paths

export interface InstallationCandidate {
  path: string;
  kind: InstallationKind;
  version: string;
}

export interface FindInstallationOptions {
  interactive: boolean;
}

export interface ClaudeCodeInstallationInfo {
  cliPath?: string; // Only set for npm installs
  version: string;
  nativeInstallationPath?: string; // Path to the native binary
  source: InstallationSource;
}

export interface StartupCheckInfo {
  wasUpdated: boolean;
  oldVersion: string | null;
  newVersion: string | null;
  ccInstInfo: ClaudeCodeInstallationInfo;
}
