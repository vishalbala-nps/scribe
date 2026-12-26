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
		preview = preview == null ? "" : withoutHalfAnEmoji(preview);
	}

	static NoteSummary of(Note note) {
		String text = note.getContent();
		return new NoteSummary(note.getId(), note.getTitle(),
				text.substring(0, Math.min(text.length(), PREVIEW_LENGTH)),
				note.getFolderId(), note.isPinned(), note.getCreatedAt(), note.getUpdatedAt());
	}

	/** Java stores an emoji as two characters. Cutting between them gives invalid text. */
	private static String withoutHalfAnEmoji(String text) {
		boolean cut = !text.isEmpty() && Character.isHighSurrogate(text.charAt(text.length() - 1));
		return cut ? text.substring(0, text.length() - 1) : text;
	}
}
