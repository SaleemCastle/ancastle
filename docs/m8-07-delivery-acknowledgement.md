# M8-07 Delivery acknowledgement

Successful delivery and pickup outcomes record a metadata-only recipient
response in the existing immutable delivery event:

- `ACKNOWLEDGED`: the recipient confirmed handover; the API records a server
  timestamp.
- `DECLINED`: the recipient declined to acknowledge; no acknowledgement
  timestamp is set.
- `UNAVAILABLE`: recipient acknowledgement could not be obtained; no
  acknowledgement timestamp is set.

The event's database-created timestamp records when every outcome was recorded.
Delivered quantities remain in the same outcome event and are posted through
the M5 fulfilment transaction. Event history is readable only within the
verified organization and farm through the existing delivery read permission.

This scope stores no recipient name, signature, image, document, upload, GPS
data, or external file reference. There is no configured private file-storage
provider or approved retention policy in the repository. Existing M8-06 events
remain valid with null acknowledgement fields; new complete and partial stop
outcomes require an acknowledgement result. Failed attempts do not fabricate
recipient acknowledgement.
