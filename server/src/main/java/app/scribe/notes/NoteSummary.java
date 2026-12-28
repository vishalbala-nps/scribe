package app.scribe.notes;

import java.time.Instant;
import java.util.UUID;

/** A note in a list: only the start of its text. */
public record NoteSummary(UUID id, String title, String preview, UUID folderId, boolean pinned,
		Instant createdAt, Instant updatedAt) {

	private static final int PREVIEW_LENGTH = 200;

	/** Runs for every new summary, also for those that a query creates. */
	public NoteSummary {
		title = title == null ? "" : title;
		preview = preview == null ? "" : startOf(preview);
	}

	static NoteSummary of(Note note) {
		return new NoteSummary(note.getId(), note.getTitle(), note.getContent(), note.getFolderId(), note.isPinned(), note.getCreatedAt(), note.getUpdatedAt());
	}

	/**
	 * For Java an emoji is two characters, and cutting between them gives invalid text.
	 * For some databases it is one, so a query can give more than Java counts as 200.
	 */
	private static String startOf(String text) {
		String start = text.substring(0, Math.min(text.length(), PREVIEW_LENGTH));
		boolean cut = !start.isEmpty() && Character.isHighSurrogate(start.charAt(start.length() - 1));
		return cut ? start.substring(0, start.length() - 1) : start;
	}
}
