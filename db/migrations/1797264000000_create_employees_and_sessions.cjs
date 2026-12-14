exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE employees (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      department_id integer NOT NULL REFERENCES departments (id),
      email text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND email <> ''),
      name text NOT NULL CHECK (name = btrim(name) AND name <> ''),
      password_hash text NOT NULL,
      role text NOT NULL CHECK (role IN ('employee', 'manager', 'operator')),
      active boolean NOT NULL DEFAULT true,
      session_version integer NOT NULL DEFAULT 0 CHECK (session_version >= 0),
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX employees_department_idx ON employees (department_id);
    CREATE UNIQUE INDEX employees_one_manager_per_department
      ON employees (department_id) WHERE role = 'manager';

    CREATE TABLE groupware_sessions (
      sid varchar PRIMARY KEY,
      sess json NOT NULL,
      expire timestamp(6) NOT NULL
    );

    CREATE INDEX groupware_sessions_expire_idx ON groupware_sessions (expire);
  `);
};

exports.down = (pgm) => {
  pgm.dropTable('groupware_sessions');
  pgm.dropTable('employees');
};
