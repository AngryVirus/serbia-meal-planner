// Adds a column only when it is missing. Checked first with PRAGMA, and an error
// "duplicate column" (two starts at the same moment) is ignored: the result is the same.
// Table and column names are constants from this code, never user input.
export async function addColumnIfMissing(db, table, column, definition) {
  const cols = await db.all(`SELECT name FROM pragma_table_info('${table}')`, {});
  if (cols.some(c => c.name === column)) return;
  try {
    await db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`, {});
  } catch (error) {
    if (!/duplicate column/i.test(String(error?.message || error))) throw error;
  }
}
