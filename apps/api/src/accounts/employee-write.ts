import type { Pool, PoolClient } from 'pg';
import { withTransaction } from '../transaction.js';

export function withEmployeeWrite<T>(pool: Pool, write: (client: PoolClient) => Promise<T>) {
  return withTransaction(pool, async (client) => {
    // Serialize changes to the company-wide set of active operators.
    await client.query('SELECT pg_advisory_xact_lock(1742, 2)');
    return write(client);
  });
}
