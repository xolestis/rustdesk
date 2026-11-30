# Sindora OSS V4 — laboratory only

This variant deliberately keeps official RustDesk OSS 1.1.16 separate from the databk console backend. It does not claim that console roles enforce native RustDesk connections. Device inventory, heartbeat, audit and policies need real-client validation; direct server management and web remote access are unavailable.

## Build
Use a clean checkout of upstream frontend commit 9bca1f31f6430d78def615536eae58fa6ecb7e36. Run brand.mjs then oss-mode.mjs, npm ci, npm run build, Docker build with tag sindora-console-web:oss-v4. Preserve corresponding source and notices for AGPL distribution.

## Deploy
Use a dedicated directory and project sindora-oss-lab, new secrets, new named volumes. Pull rustdesk/rustdesk-server:1.1.16, record its local RepoDigest as OSS_SERVER_IMAGE. Never reuse production keys or V3 database. Stop previous lab containers before publishing overlapping ports 21115–21117. Console listens on 192.168.10.161:21125; restrict all lab ports to authorized test hosts. No real credentials over HTTP. Backend is not published and does not share the RustDesk network.

## Acceptance
- Four containers running, backend healthy, no socket mounts, no privilege escalation.
- UI login and roles; native client ready on two test PCs using new public key.
- API heartbeat and device inventory; real native session and audit events; address book.
- Negative tests: API namespaces custom-client, nexus, servers, web-client, system-update, settings/server-management and settings/web-client return 403 for GET/POST/PUT/DELETE, including mixed case; removed pages return 404.
- Verify old lab data and keys remain intact. Check native connections independently of console permissions; never claim server-side enforcement of console RBAC on OSS.
- Verify backup/restore, image vulnerabilities, HTTPS, resources, process UIDs and egress before production.
- Backend modules remain in upstream image; ingress blocks are not physical module removal. Read-only update discovery may still run internally.
- Rollback: stop OSS project (no volume deletion), restart previous four named containers. Never run down -v or prune.
