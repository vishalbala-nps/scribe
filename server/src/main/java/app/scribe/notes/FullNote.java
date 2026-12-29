package app.scribe.notes;

import java.time.Instant;
import java.util.UUID;

/** A note with its whole text. The version goes up when the title or the text changes. */
public record FullNote(UUID id, String title, String content, UUID folderId, boolean pinned, long version,
		Instant createdAt, Instant updatedAt) {

	static FullNote of(Note note) {
		return new FullNote(note.getId(), note.getTitle(), note.getContent(), note.getFolderId(), note.isPinned(),
				note.getVersion(), note.getCreatedAt(), note.getUpdatedAt());
	}
}
