package app.scribe.folders;

import app.scribe.folders.FolderService.FolderList;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The addresses for folders. "userId" always comes from the token. */
@RestController
@RequestMapping("/api/v1/folders")
class FolderController {

	private final FolderService folders;

	FolderController(FolderService folders) {
		this.folders = folders;
	}

	// What a client may send. A field that is missing is null, others are ignored.

	record NewFolder(String name, UUID parentId) {
	}

	record NewName(String name) {
	}

	/** Null means the top level. Refused if it is missing, because that is a mistake. */
	record MoveFolder(@JsonProperty(required = true) UUID parentId) {
	}

	@GetMapping
	FolderList list(@AuthenticationPrincipal String userId) {
		return folders.list(userId);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	FolderSummary create(@AuthenticationPrincipal String userId, @RequestBody NewFolder folder) {
		return folders.create(userId, folder.name(), folder.parentId());
	}

	@PatchMapping("/{id}")
	FolderSummary rename(@AuthenticationPrincipal String userId, @PathVariable UUID id, @RequestBody NewName change) {
		return folders.rename(userId, id, change.name());
	}

	@PutMapping("/{id}/parent")
	FolderSummary move(@AuthenticationPrincipal String userId, @PathVariable UUID id, @RequestBody MoveFolder move) {
		return folders.move(userId, id, move.parentId());
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@AuthenticationPrincipal String userId, @PathVariable UUID id) {
		folders.delete(userId, id);
	}
}
