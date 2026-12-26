package app.scribe.notes;

import java.time.Instant;
import java.util.UUID;

/** A note with its whole text. */
public record FullNote(UUID id, String title, String content, UUID folderId, boolean pinned,
		Instant createdAt, Instant updatedAt) {

	public FullNote {
		title = title == null ? "" : title;
		content = content == null ? "" : content;
	}

	static FullNote of(Note note) {
		return new FullNote(note.getId(), note.getTitle(), note.getContent(), note.getFolderId(), note.isPinned(),
				note.getCreatedAt(), note.getUpdatedAt());
	}
}
