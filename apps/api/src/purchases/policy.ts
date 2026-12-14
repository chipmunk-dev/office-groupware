import type { PurchaseAction } from '@groupware/contracts';
import { approvalActionAllowedInState, canPerformApprovalAction } from '../approvals/workflow.js';
import type { Account } from '../accounts/session.js';

export type Status = 'draft' | 'pending' | 'approved' | 'rejected';
export type Action = PurchaseAction['action'] | 'edit';

export type DocumentState = {
  authorId: number;
  approverId: number | null;
  departmentId: number;
  status: Status;
  completion: { purchasedOn: string; actualAmount: number; completedByName: string; completedAt: string } | null;
};

export function canActOnDocument(account: Account, document: DocumentState, action: Action) {
  return action === 'complete'
    ? account.role === 'operator' && account.canPurchase
    : canPerformApprovalAction(account, document, action);
}

export function isActionAvailable(account: Account, document: DocumentState, action: Action) {
  if (!canActOnDocument(account, document, action)) return false;
  return action === 'complete'
    ? document.status === 'approved' && document.completion === null
    : approvalActionAllowedInState(document.status, action);
}

export function availableActions(account: Account, document: DocumentState) {
  const actions: Action[] = ['edit', 'submit', 'withdraw', 'approve', 'reject', 'complete'];
  return actions.filter((action) => isActionAvailable(account, document, action));
}
