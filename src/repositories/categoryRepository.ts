import type { Db } from '../db/types';
import type { Category } from '../domain/types';

interface CategoryRow {
  id: number;
  name: string;
  color: string;
  sort_order: number;
}

export class CategoryRepository {
  constructor(private db: Db) {}

  async list(): Promise<Category[]> {
    const rows = await this.db.getAllAsync<CategoryRow>('SELECT * FROM categories ORDER BY sort_order, id', []);
    return rows.map((r) => ({ id: r.id, name: r.name, color: r.color, sortOrder: r.sort_order }));
  }

  async create(name: string, color: string): Promise<number> {
    const max = await this.db.getFirstAsync<{ m: number | null }>('SELECT MAX(sort_order) AS m FROM categories', []);
    const res = await this.db.runAsync('INSERT INTO categories (name, color, sort_order) VALUES (?, ?, ?)', [
      name,
      color,
      (max?.m ?? -1) + 1,
    ]);
    return res.lastInsertRowId;
  }

  async update(id: number, name: string, color: string): Promise<void> {
    await this.db.runAsync('UPDATE categories SET name = ?, color = ? WHERE id = ?', [name, color, id]);
  }

  async delete(id: number): Promise<void> {
    // ON DELETE SET NULL needs foreign_keys on; do it explicitly as well.
    await this.db.runAsync('UPDATE tasks SET category_id = NULL WHERE category_id = ?', [id]);
    await this.db.runAsync('DELETE FROM categories WHERE id = ?', [id]);
  }

  async reorder(ids: number[]): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      for (let i = 0; i < ids.length; i++) {
        await this.db.runAsync('UPDATE categories SET sort_order = ? WHERE id = ?', [i, ids[i]]);
      }
    });
  }

  async count(): Promise<number> {
    const row = await this.db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM categories', []);
    return row?.n ?? 0;
  }
}
