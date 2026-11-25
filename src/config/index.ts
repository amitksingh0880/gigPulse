/* v8 ignore start */
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import YAML from 'yaml';
import { ConfigSchema, AppConfig } from './schema.js';
/* v8 ignore stop */

// Auto-load environment variables from .env if present
dotenv.config();

/**
 * Replaces ${VAR} or ${VAR:-default} placeholders in text with process.env values.
 */
export function substituteEnvVars(content: string): string {
  return content.replace(/\$\{([^}:]+)(?::-([^}]*))?\}/g, (_, varName, defaultValue) => {
    const val = process.env[varName];
    if (val !== undefined && val !== '') {
      return val;
    }
    return defaultValue !== undefined ? defaultValue : '';
  });
}

/**
 * Validates and transforms a raw object into a typed AppConfig.
 */
export function loadConfigFromObject(raw: unknown): AppConfig {
  return ConfigSchema.parse(raw);
}

/**
 * Loads and parses configuration from a YAML file (defaulting to config.yaml).
 * Supports environment variable interpolation via ${VAR}.
 */
export function loadConfig(filePath?: string): AppConfig {
  const targetPath = filePath
    ? path.resolve(process.cwd(), filePath)
    : process.env.CONFIG_PATH
      ? path.resolve(process.cwd(), process.env.CONFIG_PATH)
      : path.resolve(process.cwd(), 'config.yaml');

  if (!fs.existsSync(targetPath)) {
    throw new Error(`Configuration file not found: ${targetPath}`);
  }

  const fileContent = fs.readFileSync(targetPath, 'utf-8');
  const interpolated = substituteEnvVars(fileContent);
  const parsed = YAML.parse(interpolated);

  return loadConfigFromObject(parsed);
}

export { ConfigSchema, type AppConfig };
