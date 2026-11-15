// Jumlah orang yang dibutuhkan untuk satu lowongan. NULL berarti tidak disebutkan.
exports.up = (pgm) =>
  pgm.sql(
    "ALTER TABLE jobs ADD COLUMN openings integer CHECK (openings BETWEEN 1 AND 9999);",
  );
exports.down = (pgm) => pgm.sql("ALTER TABLE jobs DROP COLUMN openings;");
