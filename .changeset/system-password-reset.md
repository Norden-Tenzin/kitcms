---
'@kitcms/core': patch
---

System API: `POST /api/system/users/reset` emails an existing user a password-reset link (one hour), for platforms that manage users from outside the admin. Same token as the other system endpoints; `sent: false` for an unknown email, `409` when email is off.
