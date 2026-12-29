package app.scribe.notes;

import app.scribe.account.UserRepository;
import app.scribe.common.ApiException;
import app.scribe.common.Texts;
import app.scribe.folders.FolderRepository;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Slice;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/** The rules for notes. "userId" is always the person who is asking. */
@Service
class NoteService {

	private static final int MAX_TITLE_LENGTH = 500;
	private static final int MAX_CONTENT_BYTES = 1_000_000;
	private static final int MAX_LIMIT = 100;
	private static final int MAX_SEARCH_LENGTH = 200;
	/** Far more than anybody has. Keeps the position of a note within a number. */
	private static final int MAX_PAGE = 1_000_000;
	/** Instead of the ID of a folder, this lists the notes that are in none. */
	private static final String ROOT = "root";

	private final NoteRepository notes;
	private final FolderRepository folders;
	private final UserRepository users;
	private final TransactionTemplate transaction;

	NoteService(NoteRepository notes, FolderRepository folders, UserRepository users,
			TransactionTemplate transaction) {
		this.notes = notes;
		this.folders = folders;
		this.users = users;
		this.transaction = transaction;
	}

	record NotePage(List<NoteSummary> items, boolean hasMore) {
	}

	/**
	 * Leaves out every filter that is null. An empty "search" gives all notes.
	 * "folder" is an ID or "root".
	 */
	NotePage list(String userId, String folder, Boolean pinned, String search, int page, int limit) {
		String text = search == null ? "" : Texts.storable(search).strip();
		if (page < 0 || page > MAX_PAGE || limit < 1 || limit > MAX_LIMIT || text.length() > MAX_SEARCH_LENGTH) {
			throw new ApiException(HttpStatus.BAD_REQUEST, "bad_request");
		}
		boolean inRoot = ROOT.equals(folder);
		UUID folderId = folder == null || inRoot ? null : idOf(folder);
		Slice<NoteSummary> found = notes.page(userId, folderId, inRoot, pinned,
				text.isEmpty() ? null : pattern(text), PageRequest.of(page, limit));
		return new NotePage(found.getContent(), found.hasNext());
	}

	private static UUID idOf(String text) {
		try {
			return UUID.fromString(text);
		}
		catch (IllegalArgumentException error) {
			throw new ApiException(HttpStatus.BAD_REQUEST, "bad_request");
		}
	}

	/**
	 * In a query, "%" stands for any text and "_" for any character. The "!" in front
	 * of them says that the character itself is meant, see NoteRepository.
	 */
	private static String pattern(String text) {
		return "%" + text.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
	}

	FullNote open(String userId, UUID id) {
		return notes.findByIdAndOwnerId(id, userId).map(FullNote::of).orElseThrow(NoteService::notFound);
	}

	FullNote create(String userId, String newTitle, String newContent, UUID folderId) {
		String title = Texts.storable(newTitle);
		String content = Texts.storable(newContent);
		checkLimits(title, content);
		return transaction.execute(status -> {
			lockAndCheckFolder(userId, folderId);
			return FullNote.of(notes.save(new Note(userId, folderId, title, content, now())));
		});
	}

	/**
	 * Leaves everything as it is that is null. "version" is the one that the title or text
	 * is based on. If somebody has changed them since, nothing is saved.
	 */
	NoteSummary change(String userId, UUID id, String newTitle, String newContent, Boolean pinned, Long version) {
		String title = Texts.storable(newTitle);
		String content = Texts.storable(newContent);
		checkLimits(title, content);
		if (version == null && (title != null || content != null)) {
			throw new ApiException(HttpStatus.BAD_REQUEST, "bad_request");
		}
		try {
			return changeOnce(userId, id, title, content, pinned, version);
		}
		catch (ConcurrencyFailureException error) {
			// Another request changed or deleted this note after it was loaded here. The
			// second time, the version is an old one, or there is no such note any more.
			return changeOnce(userId, id, title, content, pinned, version);
		}
	}

	private NoteSummary changeOnce(String userId, UUID id, String title, String content, Boolean pinned,
			Long version) {
		return transaction.execute(status -> {
			if (title != null || content != null) {
				Note note = notes.findByIdAndOwnerId(id, userId).orElseThrow(NoteService::notFound);
				if (!note.getVersion().equals(version)) {
					throw new ApiException(HttpStatus.CONFLICT, "version_conflict", Map.of("note", FullNote.of(note)));
				}
				// Hibernate saves the changes of a loaded note before the next query.
				note.changeText(title == null ? note.getTitle() : title,
						content == null ? note.getContent() : content, now());
			}
			if (pinned != null) {
				notes.star(id, userId, pinned);
			}
			return summary(userId, id);
		});
	}

	/** Takes the note out of its folder if "folderId" is null. */
	NoteSummary move(String userId, UUID id, UUID folderId) {
		return transaction.execute(status -> {
			lockAndCheckFolder(userId, folderId);
			notes.move(id, userId, folderId);
			return summary(userId, id);
		});
	}

	private NoteSummary summary(String userId, UUID id) {
		return notes.summary(id, userId).orElseThrow(NoteService::notFound);
	}

	@Transactional
	void delete(String userId, UUID id) {
		if (notes.delete(id, userId) == 0) {
			throw notFound();
		}
	}

	private static void checkLimits(String title, String content) {
		if (title != null && title.length() > MAX_TITLE_LENGTH) {
			throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "title_too_long");
		}
		if (content != null && content.getBytes(StandardCharsets.UTF_8).length > MAX_CONTENT_BYTES) {
			throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "content_too_long");
		}
	}

	/**
	 * Waits until no folder of this person is being changed. After that, the folder
	 * cannot be deleted before the note is saved. Changing a text needs no lock.
	 */
	private void lockAndCheckFolder(String userId, UUID folderId) {
		// Without a user, the account was deleted, but its token is still valid.
		users.lock(userId).orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "unauthorized"));
		if (folderId != null && !folders.existsByIdAndOwnerId(folderId, userId)) {
			throw notFound();
		}
	}

	/** The same answer for "does not exist" and "belongs to somebody else". */
	private static ApiException notFound() {
		return new ApiException(HttpStatus.NOT_FOUND, "not_found");
	}

	/** Databases keep times with different precision. All of them can keep milliseconds. */
	private static Instant now() {
		return Instant.now().truncatedTo(ChronoUnit.MILLIS);
	}
}
