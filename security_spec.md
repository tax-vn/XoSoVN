# Security Specification — XoSoVN Live & Smart (AI Role & Quota RBAC)

## 1. Data Invariants
1. **Primary Admin Authority**: Only the verified Google account `thongbao.khaithue@gmail.com` (`request.auth.token.email_verified == true`) is `isPrimaryAdmin()`.
2. **No Self-Privilege Escalation**: Regular users cannot create a profile with `role == 'ADMIN'`, cannot raise their own `ai_quota_limit`, cannot toggle their own `ai_enabled`, and cannot decrement/reset their own `ai_quota_used`.
3. **Monotonic AI Quota Consumption**: A regular user can only increment their own `ai_quota_used` by exactly `+1` when `existing().ai_enabled == true` and `existing().ai_quota_used < existing().ai_quota_limit`.
4. **Pre-Grant Integrity (`/ai_quota_grants/{grantId}`)**: Only `isPrimaryAdmin()` can create, update, delete, or list pre-grants. A regular user can only `get` the single grant whose `email` equals their own verified `request.auth.token.email`, and can only apply its exact `ai_quota_limit` / `ai_enabled` / `grant_pro` values during sync.
5. **PII Isolation**: Non-admin users can only `get` their own `/users/{uid}` document (`allow list` on `/users` is strictly restricted to `isPrimaryAdmin()`).
6. **Strict Schema & Temporal Integrity**: Every `create` and `update` passes `isValid[Entity](incoming())`, verifies `createdAt == request.time` / `updatedAt == request.time`, and locks immutable fields (`id`, `email`, `user_id`, `createdAt`).

## 2. Dirty Dozen Adversarial Payloads (All MUST Return PERMISSION_DENIED)
1. Regular user creates `/users/{uid}` with `{ role: "ADMIN", ai_quota_limit: 99999 }`.
2. Regular user updates own `/users/{uid}` to increase `ai_quota_limit` from `3` to `500`.
3. Regular user updates own `/users/{uid}` to reset `ai_quota_used` from `3` to `0`.
4. Regular user updates own `/users/{uid}` with `ai_quota_used: 4` when `ai_quota_limit == 3`.
5. Unverified email spoof (`email: "thongbao.khaithue@gmail.com"`, `email_verified: false`) attempts `list` on `/users`.
6. Regular user attempts `list` on `/users` to scrape emails.
7. Regular user attempts `create` or `update` on `/ai_quota_grants/{grantId}`.
8. Regular user attempts `get` on another user's `/ai_quota_grants/{otherGrantId}`.
9. Regular user injects ghost field `{ isSuperAdmin: true }` into `/users/{uid}` update.
10. Regular user spoofs `updatedAt` with past client timestamp instead of `request.time`.
11. Regular user modifies another user's `/saved_tickets/{ticketId}`.
12. Regular user creates `/users/{uid}` with a 200-char poisoned document ID failing `isValidId`.
