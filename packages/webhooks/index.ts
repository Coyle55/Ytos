// Outbound Svix helpers (webhooks.send, webhooks.getAppPortal) were removed
// for Phase 1 — this app has no outbound webhook delivery use case.
//
// This package is kept for the inbound Clerk webhook path: the `svix`
// dependency below verifies Clerk's webhook signatures in
// apps/api/app/webhooks/auth/route.ts.
export {};
