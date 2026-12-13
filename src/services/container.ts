import type { Db } from '../db/types';
import { BackupRepository } from '../repositories/backupRepository';
import { CategoryRepository } from '../repositories/categoryRepository';
import { CompletionRepository } from '../repositories/completionRepository';
import { SettingsRepository } from '../repositories/settingsRepository';
import { SiteRepository } from '../repositories/siteRepository';
import { TaskRepository } from '../repositories/taskRepository';

export function createRepositories(db: Db) {
  return {
    tasks: new TaskRepository(db),
    completions: new CompletionRepository(db),
    categories: new CategoryRepository(db),
    settings: new SettingsRepository(db),
    sites: new SiteRepository(db),
    backup: new BackupRepository(db),
  };
}

export type Repositories = ReturnType<typeof createRepositories>;
