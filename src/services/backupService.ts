import type { BackupRepository, Dump } from '../repositories/backupRepository';
import { ValidationError } from './taskService';

export const BACKUP_FORMAT = 'daily-routine-backup';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  data: Dump;
}

export class BackupService {
  constructor(private backup: BackupRepository) {}

  async exportJson(now = new Date()): Promise<string> {
    const file: BackupFile = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: now.toISOString(),
      data: await this.backup.dump(),
    };
    return JSON.stringify(file);
  }

  /** Replaces everything in the app with the backup's contents. */
  async importJson(json: string): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new ValidationError("That file isn't a backup from this app.");
    }
    const file = parsed as Partial<BackupFile>;
    if (!file || file.format !== BACKUP_FORMAT || typeof file.data !== 'object' || !file.data) {
      throw new ValidationError("That file isn't a backup from this app.");
    }
    if ((file.version ?? 0) > BACKUP_VERSION) {
      throw new ValidationError('This backup comes from a newer version of the app.');
    }
    await this.backup.restore(file.data);
  }
}
