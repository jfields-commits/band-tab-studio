# Simultaneous edits: how conflicts resolve

Band Tab Studio stores each song as a Yjs document. Every edit is a small update that each device merges,
so two people can edit at once. These are the rules for when they touch the same thing
(tests: `tests/collab.test.ts`).

| Both people… | Result |
| --- | --- |
| edit different beats, bars or tracks | Both edits are kept. |
| change the same beat | One version is kept, the same one on every device. The bar keeps its beat count. |
| replace the same whole bar (paste, clear) | One person's bar is kept; it is never doubled. |
| change the same bar setting (time signature, section, repeat, tempo) | One change is kept; bars stay aligned across tracks. |
| move the same track | The track appears once. |
| insert beats or bars on purpose (even exact copies) | All inserts are kept. |
| undo | Each person's undo only reverts their own edits. |

## How it works

A beat or bar setting is changed by deleting the old entry and inserting a new one. If two people do that to
the same entry at the same moment, both new entries survive. To clean that up, each replacement carries a
hidden slot key copied from the entry it replaced (or, for entries that never had one, the Yjs item id,
which is the same on every device). After merging edits from others, each device keeps the first entry for a
slot key in document order, which is identical everywhere, and deletes the rest (`SongStore.repair`).
Fresh entries get fresh keys, so deliberate inserts are never touched. Slot keys never leave the store:
`snap()` strips them, so versions, exports and the clipboard don't contain them.

A doubled master bar is only repaired while the master list is longer than every track, which is the
signature of a simultaneous setting change rather than an inserted bar.

## Known limitation

Moving a track rebuilds it, because Yjs maps can't be moved. A note someone types into that track during
the same second as the move is lost (marked as an expected failure in the tests). Fixing this needs a
song-format change, such as a separate track order list, and its own compatibility tests and recovery plan.

## Server cleanup

The server periodically merges old edits into one snapshot (`netlify/lib/compact.ts`). The snapshot write
only succeeds if nobody else replaced it since it was read (etag check). An edit is deleted only after a
snapshot containing it is stored, so two cleanups at once can't lose edits (`tests/compact.test.ts`).
