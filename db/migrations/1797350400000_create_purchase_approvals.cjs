exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE employees ADD COLUMN can_purchase boolean NOT NULL DEFAULT false;
    ALTER TABLE employees ADD CONSTRAINT purchase_permission_requires_operator
      CHECK (NOT can_purchase OR role = 'operator');

    CREATE TABLE approval_documents (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      kind text NOT NULL CHECK (kind = 'purchase'),
      author_id integer NOT NULL REFERENCES employees(id),
      department_id integer NOT NULL REFERENCES departments(id),
      approver_id integer REFERENCES employees(id),
      status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'approved', 'rejected')),
      version integer NOT NULL DEFAULT 1 CHECK (version > 0),
      updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CHECK (approver_id IS DISTINCT FROM author_id),
      CHECK ((status = 'draft') = (approver_id IS NULL))
    );

    CREATE TABLE purchase_requests (
      document_id integer PRIMARY KEY REFERENCES approval_documents(id),
      item_name text NOT NULL CHECK (length(btrim(item_name)) BETWEEN 1 AND 120),
      quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
      estimated_unit_price bigint NOT NULL CHECK (estimated_unit_price BETWEEN 1 AND 1000000000000),
      needed_on date NOT NULL,
      reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 2000)
    );

    CREATE TABLE purchase_fulfillments (
      document_id integer PRIMARY KEY REFERENCES purchase_requests(document_id),
      purchased_on date NOT NULL,
      actual_amount bigint NOT NULL CHECK (actual_amount BETWEEN 1 AND 1000000000000),
      completed_by integer NOT NULL REFERENCES employees(id),
      completed_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE approval_events (
      document_id integer NOT NULL REFERENCES approval_documents(id),
      version integer NOT NULL CHECK (version > 0),
      actor_id integer NOT NULL REFERENCES employees(id),
      action text NOT NULL CHECK (action IN ('create', 'edit', 'submit', 'withdraw', 'approve', 'reject', 'complete')),
      previous_status text,
      next_status text NOT NULL,
      changes jsonb NOT NULL,
      occurred_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (document_id, version)
    );

    CREATE INDEX approval_documents_author_idx ON approval_documents (author_id);
    CREATE INDEX approval_documents_approver_idx ON approval_documents (approver_id, department_id);
  `);
};

exports.down = (pgm) => {
  pgm.dropTable('approval_events');
  pgm.dropTable('purchase_fulfillments');
  pgm.dropTable('purchase_requests');
  pgm.dropTable('approval_documents');
  pgm.dropColumn('employees', 'can_purchase');
};
