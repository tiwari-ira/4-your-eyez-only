import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export function localDatabase(filename=':memory:') {
  const sqlite = new DatabaseSync(filename);
  sqlite.exec('PRAGMA foreign_keys=ON');
  if (!sqlite.prepare("SELECT name FROM sqlite_master WHERE name='entries'").get()) {
    sqlite.exec(readFileSync(new URL('../drizzle/0000_archive.sql',import.meta.url),'utf8'));
  }
  if (!sqlite.prepare("SELECT name FROM sqlite_master WHERE name='photo_chunks'").get()) {
    sqlite.exec(readFileSync(new URL('../drizzle/0001_photo_chunks.sql',import.meta.url),'utf8'));
  }
  function prepare(sql) {
    const statement=sqlite.prepare(sql);
    function bound(params) {
      return {
        bind:(...values)=>bound(values),
        first:async()=>statement.get(...params) ?? null,
        all:async()=>({results:statement.all(...params)}),
        run:async()=>({meta:statement.run(...params)})
      };
    }
    return bound([]);
  }
  async function batch(statements) {
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      const results=[];
      for (const statement of statements) results.push(await statement.all());
      sqlite.exec('COMMIT');
      return results;
    } catch(error) { sqlite.exec('ROLLBACK'); throw error; }
  }
  return {prepare,batch};
}
