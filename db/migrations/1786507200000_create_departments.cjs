exports.up = (pgm) => {
  pgm.createTable('departments', {
    id: { type: 'integer', sequenceGenerated: { precedence: 'ALWAYS' }, primaryKey: true },
    name: { type: 'text', notNull: true, unique: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('CURRENT_TIMESTAMP') },
  });
  pgm.addConstraint('departments', 'departments_name_not_blank', {
    check: "name = btrim(name) AND name <> ''",
  });
};

exports.down = (pgm) => {
  pgm.dropTable('departments');
};
