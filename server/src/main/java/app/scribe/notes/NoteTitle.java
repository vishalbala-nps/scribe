package app.scribe.notes;

import java.util.UUID;

/** What an export needs to know about a note before it reads the text. */
public record NoteTitle(UUID id, String title, UUID folderId) {

	/** A note without a title has null in the database. */
	public NoteTitle {
		title = title == null ? "" : title;
	}
}
