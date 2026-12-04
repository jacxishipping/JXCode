# JXCode edition

Modified 2026-12-04. Based on Wren by Osian Enterprise.
The original LICENSE, NOTICE, authorship, and attribution are retained.

JXCode is a visual website and app builder with real code export. Its interface
uses neutral surfaces, a blue accent, a flat JX monogram, and real page previews.
Controls use an 8px corner radius and a 4px spacing rhythm. Motion uses short
transitions, and follows the device's reduced-motion preference. Content inside
the canvas keeps the project's own styles and animations.

The name appears in the Studio, sign-in flows, agent, cloud/database/analytics
labels, policy pages, app-shell display metadata, and generated-code headers.
Upstream plugin authors and original project notices keep their attribution.

Existing browser storage, IndexedDB names, database records, environment variable
names, wire protocols, app IDs, and saved project formats remain compatible.
No account or project migration is needed. Third-party OAuth app registrations
retain the display names configured by their owners.

## Build and deployment

Use Node.js 22.18 or newer, run `npm ci`, `npm run build`, and `npm run typecheck`.
The deployed source archive is available through the Source code link in the
footer. The public server uses `/etc/wren-connect.env`, persistent data in
`/var/lib/wren-connect`, and the `wren-connect` systemd service.

Each deployment goes into a new `/opt/wren-connect/releases/` directory. Check it
on a private port, retain a configuration/data backup and the previous release,
switch the `current` symlink atomically, restart the service, and check public
health, project editing, export, and reload. Roll back by restoring the previous
symlink and restarting the service. This edition does not change database schemas.

The initial deployment had one existing test failure: the sharing test expects
insertion order for invitations that can have identical millisecond timestamps.
Keep that test visible when comparing verification results.
