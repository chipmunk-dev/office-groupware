exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE approval_documents DROP CONSTRAINT approval_documents_kind_check,
      DROP CONSTRAINT approval_documents_status_check;
    ALTER TABLE approval_documents ADD CONSTRAINT approval_documents_kind_check
      CHECK (kind IN ('purchase', 'leave')),
      ADD CONSTRAINT approval_documents_status_check
      CHECK (status IN ('draft', 'pending', 'approved', 'rejected') OR (status = 'cancelled' AND kind = 'leave'));
    ALTER TABLE approval_events DROP CONSTRAINT approval_events_action_check;
    ALTER TABLE approval_events ADD CONSTRAINT approval_events_action_check
      CHECK (action IN ('create', 'edit', 'submit', 'withdraw', 'approve', 'reject', 'complete', 'cancel'));

    CREATE TABLE leave_requests (
      document_id integer PRIMARY KEY REFERENCES approval_documents(id),
      starts_on date NOT NULL,
      ends_on date NOT NULL,
      days integer NOT NULL CHECK (days BETWEEN 1 AND 366),
      reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 2000),
      CHECK (starts_on <= ends_on)
    );

    CREATE TABLE leave_balances (
      employee_id integer PRIMARY KEY REFERENCES employees(id),
      days integer NOT NULL DEFAULT 0 CHECK (days >= 0)
    );

    CREATE TABLE leave_ledger (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      employee_id integer NOT NULL REFERENCES leave_balances(employee_id),
      document_id integer REFERENCES leave_requests(document_id),
      actor_id integer NOT NULL REFERENCES employees(id),
      kind text NOT NULL,
      delta integer NOT NULL,
      occurred_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (document_id, kind),
      CHECK (
        (kind = 'grant' AND document_id IS NULL AND delta > 0) OR
        (kind = 'approve' AND document_id IS NOT NULL AND delta < 0) OR
        (kind = 'cancel' AND document_id IS NOT NULL AND delta > 0)
      )
    );

    CREATE TABLE notices (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      author_id integer NOT NULL REFERENCES employees(id),
      department_id integer REFERENCES departments(id),
      title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
      body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 3000),
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX notices_department_idx ON notices (department_id, id DESC);
    CREATE INDEX approvals_leave_calendar_idx
      ON approval_documents (department_id, author_id) WHERE kind = 'leave' AND status = 'approved';
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP INDEX approvals_leave_calendar_idx;
    ALTER TABLE approval_documents DROP CONSTRAINT approval_documents_kind_check,
      DROP CONSTRAINT approval_documents_status_check;
    ALTER TABLE approval_documents ADD CONSTRAINT approval_documents_kind_check CHECK (kind = 'purchase'),
      ADD CONSTRAINT approval_documents_status_check CHECK (status IN ('draft', 'pending', 'approved', 'rejected'));
    ALTER TABLE approval_events DROP CONSTRAINT approval_events_action_check;
    ALTER TABLE approval_events ADD CONSTRAINT approval_events_action_check
      CHECK (action IN ('create', 'edit', 'submit', 'withdraw', 'approve', 'reject', 'complete'));
  `);
  pgm.dropTable('notices');
  pgm.dropTable('leave_ledger');
  pgm.dropTable('leave_balances');
  pgm.dropTable('leave_requests');
};
