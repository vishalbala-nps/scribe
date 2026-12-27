package app.scribe.notes;

import java.util.UUID;

/** How many notes are in a folder. "folderId" is null for the notes in no folder. */
public record FolderCount(UUID folderId, long notes) {
}
