package app.scribe.notes;

import app.scribe.account.User;
import app.scribe.common.ApiException;
import app.scribe.folders.FolderRepository;
import jakarta.persistence.EntityManager;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.dao.DataIntegrityViolationException;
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
	/** Far more than anybody has. Keeps the position of a note within a number. */
	private static final int MAX_PAGE = 1_000_000;

	private final NoteRepository notes;
	private final FolderRepository folders;
	private final EntityManager entities;
	private final TransactionTemplate transaction;

	NoteService(NoteRepository notes, FolderRepository folders, EntityManager entities,
			TransactionTemplate transaction) {
		this.notes = notes;
		this.folders = folders;
		this.entities = entities;
		this.transaction = transaction;
	}

	record NotePage(List<NoteSummary> items, boolean hasMore) {
	}

	NotePage list(UUID userId, UUID folderId, Boolean pinned, int page, int limit) {
		if (page < 0 || page > MAX_PAGE || limit < 1 || limit > MAX_LIMIT) {
			throw new ApiException(HttpStatus.BAD_REQUEST, "bad_request");
		}
		Slice<NoteSummary> found = notes.page(userId, folderId, pinned, PageRequest.of(page, limit));
		return new NotePage(found.getContent(), found.hasNext());
	}

	FullNote open(UUID userId, UUID id) {
		return notes.findFullNoteByIdAndOwnerId(id, userId).orElseThrow(NoteService::notFound);
	}

	FullNote create(UUID userId, String title, String content, UUID folderId) {
		checkLimits(title, content);
		checkFolder(userId, folderId);
		try {
			return transaction.execute(status -> {
				// Only the ID of the user is needed, so the row is not loaded.
				User owner = entities.getReference(User.class, userId);
				return FullNote.of(notes.save(new Note(owner, folderId, title, content, now())));
			});
		}
		catch (DataIntegrityViolationException error) {
			// The database refuses a note without an owner: the account was deleted.
			throw new ApiException(HttpStatus.UNAUTHORIZED, "unauthorized");
		}
	}

	/** Leaves everything as it is that is null. */
	NoteSummary change(UUID userId, UUID id, String title, String content, Boolean pinned) {
		checkLimits(title, content);
		return change(userId, id, note -> {
			note.changeText(title == null ? note.getTitle() : title,
					content == null ? note.getContent() : content, now());
			if (pinned != null) {
				note.setPinned(pinned);
			}
		});
	}

	/** Takes the note out of its folder if "folderId" is null. */
	NoteSummary move(UUID userId, UUID id, UUID folderId) {
		checkFolder(userId, folderId);
		try {
			return change(userId, id, note -> note.setFolderId(folderId));
		}
		catch (DataIntegrityViolationException error) {
			// The folder was deleted after the check.
			throw notFound();
		}
	}

	@Transactional
	void delete(UUID userId, UUID id) {
		if (notes.delete(id, userId) == 0) {
			throw notFound();
		}
	}

	private NoteSummary change(UUID userId, UUID id, Consumer<Note> change) {
		try {
			return changeOnce(userId, id, change);
		}
		catch (ConcurrencyFailureException error) {
			// Another request changed this note at the same moment. Load it again, so
			// that both changes are kept.
			return changeOnce(userId, id, change);
		}
	}

	private NoteSummary changeOnce(UUID userId, UUID id, Consumer<Note> change) {
		return transaction.execute(status -> {
			Note note = notes.findByIdAndOwnerId(id, userId).orElseThrow(NoteService::notFound);
			change.accept(note);
			// Hibernate saves the changes of a loaded note when the transaction ends.
			return NoteSummary.of(note);
		});
	}

	private static void checkLimits(String title, String content) {
		if (title != null && title.length() > MAX_TITLE_LENGTH) {
			throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "title_too_long");
		}
		if (content != null && content.getBytes(StandardCharsets.UTF_8).length > MAX_CONTENT_BYTES) {
			throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "content_too_long");
		}
	}

	private void checkFolder(UUID userId, UUID folderId) {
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
