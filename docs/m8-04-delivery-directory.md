# M8-04 delivery directory

Drivers are existing active organization memberships, represented by an explicit organization-scoped directory profile. The feature does not create users, credentials, or a driver login role. Driver display names come from the membership profile; user email and authentication data are not returned.

Vehicles are organization-owned records with a unique registration code. Optional capacity is an exact decimal quantity paired with an inventory unit. Availability and active/archive state are separate fields. Records are deactivated rather than deleted.

All routes derive organization scope from the authorized route context. OWNER, ADMIN, and MANAGER can manage the directory; STAFF can read it. PostgreSQL enforces membership ownership, vehicle tenant ownership, paired positive capacity, and prevents assigning unavailable drivers or vehicles. A driver or vehicle cannot be made unavailable or archived while an active delivery run still uses it; the run must be unassigned first.

Routes are documented in [delivery-directory.yaml](../postman/specs/delivery-directory.yaml). Assignment workflow and schedule conflict checks remain in M8-05.
