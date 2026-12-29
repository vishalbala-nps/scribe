package app.scribe.notes;

import app.scribe.notes.NoteService.NotePage;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The addresses for notes. "userId" always comes from the token. */
@RestController
@RequestMapping("/api/v1/notes")
class NoteController {

	private final NoteService notes;

	NoteController(NoteService notes) {
		this.notes = notes;
	}

	// What a client may send. A field that is missing is null, others are ignored.

	record NewNote(String title, String content, UUID folderId) {
	}

	/** "version" is the one that the title or text is based on. A star alone needs none. */
	record NoteChange(String title, String content, Boolean pinned, Long version) {
	}

	/** Null means "in no folder". Refused if it is missing, because that is a mistake. */
	record MoveNote(@JsonProperty(required = true) UUID folderId) {
	}

	/** "folderId" is the ID of a folder, or "root" for the notes in no folder. */
	@GetMapping
	NotePage list(@AuthenticationPrincipal String userId,
			@RequestParam(defaultValue = "0") int page,
			@RequestParam(defaultValue = "50") int limit,
			@RequestParam(required = false) String folderId,
			@RequestParam(required = false) Boolean pinned,
			@RequestParam(required = false) String q) {
		return notes.list(userId, folderId, pinned, q, page, limit);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	FullNote create(@AuthenticationPrincipal String userId, @RequestBody NewNote note) {
		return notes.create(userId, note.title(), note.content(), note.folderId());
	}

	@GetMapping("/{id}")
	FullNote open(@AuthenticationPrincipal String userId, @PathVariable UUID id) {
		return notes.open(userId, id);
	}

	@PatchMapping("/{id}")
	NoteSummary change(@AuthenticationPrincipal String userId, @PathVariable UUID id, @RequestBody NoteChange change) {
		return notes.change(userId, id, change.title(), change.content(), change.pinned(),
				change.version());
	}

	/** Its own address, because in a change "no folder" and "not mentioned" look the same. */
	@PutMapping("/{id}/folder")
	NoteSummary move(@AuthenticationPrincipal String userId, @PathVariable UUID id, @RequestBody MoveNote move) {
		return notes.move(userId, id, move.folderId());
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@AuthenticationPrincipal String userId, @PathVariable UUID id) {
		notes.delete(userId, id);
	}
}
