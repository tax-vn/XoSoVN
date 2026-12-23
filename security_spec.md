# XoSoVN Live & Smart — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **PII Isolation**: `/users/{userId}` and `/users/{userId}/bank_accounts/{bankId}` contain sensitive PII (email, phone, CCCD, DOB, bank account number). Only `request.auth.uid == userId` or verified `isAdmin()` may read or write them.
2. **No Self-Assigned Admin Escalation**: On `/users/{userId}` create, `role` MUST be `'USER'` and `kyc_status` MUST be `'UNVERIFIED'` or `'PENDING'`. Non-admin updates cannot mutate `role` or `kyc_status` to `'VERIFIED'`.
3. **Immutable Append-Only Ledger**: `/wallet_transactions/{txId}` MUST NEVER be updated or deleted by any client (`allow update, delete: if false;`), preserving audit integrity and idempotency.
4. **Relational Integrity**: `/order_tickets/{ticketId}` MUST reference an existing parent `/orders/{orderId}` owned by the same user, and `/users/{userId}/bank_accounts/{bankId}` MUST verify the parent `/users/{userId}` document exists.
5. **Terminal State Locking**: Once a `/withdrawal_requests/{withdrawalId}` reaches `'COMPLETED'` or `'REJECTED'`, non-admin users cannot modify it. Once an `/orders/{orderId}` reaches `'CANCELLED'`, non-admin users cannot resurrect it.
6. **Temporal & Structural Integrity**: Every document `createdAt` / `updatedAt` MUST match `request.time`, every document ID MUST satisfy `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars), every string MUST enforce `.size()`, and arrays (`numbers_json`) MUST bound `.size() <= 20` with element type checks.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Privilege Escalation on Signup**: `POST /users/{uid}` with `{ "role": "ADMIN", "kyc_status": "VERIFIED" }`.
2. **Cross-User PII Read**: `GET /users/{otherUid}` as a non-admin authenticated user.
3. **Unverified Admin Email Spoof**: Request where `token.email == "thongbao.khaithue@gmail.com"` but `token.email_verified == false`.
4. **Shadow Ghost Field Injection**: `UPDATE /users/{uid}` adding `{ "isVip": true }` (blocked by `hasOnly`).
5. **Ledger Tampering**: `UPDATE /wallet_transactions/{txId}` attempting to alter `amount` or `balance_after`.
6. **Ledger Deletion**: `DELETE /wallet_transactions/{txId}` attempting to erase a debit entry.
7. **Negative Wallet Balance**: `UPDATE /wallets/{uid}` setting `{ "deposit_balance": -50000 }`.
8. **Orphaned Order Ticket**: `CREATE /order_tickets/{id}` with a non-existent `order_id`.
9. **Identity Spoofing on Order**: `CREATE /orders/{id}` with `user_id` set to another user's UID.
10. **Withdrawal Self-Approval**: `UPDATE /withdrawal_requests/{id}` by a regular user changing `status` from `'PENDING'` to `'COMPLETED'`.
11. **ID Poisoning**: `CREATE /orders/{200-char-junk-id}` exceeding 128 chars or containing illegal characters.
12. **Unscoped List Scraping**: `LIST /wallet_transactions` or `LIST /orders` without filtering to `request.auth.uid` as a non-admin user.
