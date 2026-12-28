package app.scribe.folders;

import app.scribe.account.UserRepository;
import app.scribe.common.ApiException;
import app.scribe.common.Texts;
import app.scribe.notes.FolderCount;
import app.scribe.notes.NoteRepository;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** The rules for folders. "userId" is always the person who is asking. */
@Service
class FolderService {

	private static final int MAX_NAME_LENGTH = 255;

	private static final Comparator<FolderSummary> BY_NAME = Comparator
			.comparing(FolderSummary::name, String.CASE_INSENSITIVE_ORDER).thenComparing(FolderSummary::id);

	private final FolderRepository folders;
	private final NoteRepository notes;
	private final UserRepository users;
	private final TransactionTemplate transaction;

	FolderService(FolderRepository folders, NoteRepository notes, UserRepository users,
			TransactionTemplate transaction) {
		this.folders = folders;
		this.notes = notes;
		this.users = users;
		this.transaction = transaction;
	}

	/** "noteCount" is the number of all notes, also of those in no folder. */
	record FolderList(List<FolderSummary> folders, long noteCount) {
	}

	FolderList list(String userId) {
		long all = 0;
		Map<UUID, Long> perFolder = new HashMap<>();
		for (FolderCount count : notes.countPerFolder(userId)) {
			all += count.notes();
			perFolder.put(count.folderId(), count.notes());
		}
		List<FolderSummary> list = folders.findAllByOwnerId(userId).stream()
				.map(folder -> FolderSummary.of(folder, perFolder.getOrDefault(folder.getId(), 0L)))
				.sorted(BY_NAME)
				.toList();
		return new FolderList(list, all);
	}

	FolderSummary create(String userId, String name, UUID parentId) {
		String checkedName = checkName(name);
		return change(userId, all -> {
			if (parentId != null) {
				find(all, parentId);
			}
			return FolderSummary.of(folders.save(new Folder(userId, parentId, checkedName, now())), 0);
		});
	}

	FolderSummary rename(String userId, UUID id, String name) {
		String checkedName = checkName(name);
		return change(userId, all -> {
			Folder folder = find(all, id);
			folder.rename(checkedName, now());
			return FolderSummary.of(folder, notes.countByOwnerIdAndFolderId(userId, id));
		});
	}

	/** To the top level if "parentId" is null. */
	FolderSummary move(String userId, UUID id, UUID parentId) {
		return change(userId, all -> {
			Folder folder = find(all, id);
			// Walks up from the new place. Meeting the folder itself would make a loop.
			for (UUID above = parentId; above != null; above = find(all, above).getParentId()) {
				if (above.equals(id)) {
					throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "folder_cycle");
				}
			}
			folder.setParentId(parentId);
			return FolderSummary.of(folder, notes.countByOwnerIdAndFolderId(userId, id));
		});
	}

	/** Deletes everything inside too, for good. */
	void delete(String userId, UUID id) {
		change(userId, all -> {
			List<UUID> toDelete = new ArrayList<>();
			toDelete.add(find(all, id).getId());
			// The list grows on the way, until the last folder has nothing inside.
			for (int i = 0; i < toDelete.size(); i++) {
				UUID current = toDelete.get(i);
				for (Folder folder : all.values()) {
					if (current.equals(folder.getParentId())) {
						toDelete.add(folder.getId());
					}
				}
			}
			// From the inside to the outside. The database refuses to delete a folder
			// that still has something in it.
			Collections.reverse(toDelete);
			for (UUID folder : toDelete) {
				notes.deleteAllIn(folder, userId);
				folders.delete(folder, userId);
			}
			return null;
		});
	}

	/**
	 * Every change of a folder goes through here. Changes of one person run one after the
	 * other, because each of them first locks the row of that person. The folders are
	 * loaded after that, so nobody else can change them between a check and the saving.
	 * NoteService takes the same lock before it puts a note into a folder.
	 */
	private <T> T change(String userId, Function<Map<UUID, Folder>, T> change) {
		return transaction.execute(status -> {
			// Without a user, the account was deleted, but its token is still valid.
			users.lock(userId).orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "unauthorized"));
			Map<UUID, Folder> all = new HashMap<>();
			folders.findAllByOwnerId(userId).forEach(folder -> all.put(folder.getId(), folder));
			// Hibernate saves the changes of loaded folders when the transaction ends.
			return change.apply(all);
		});
	}

	/** The same answer for "does not exist" and "belongs to somebody else". */
	private static Folder find(Map<UUID, Folder> all, UUID id) {
		Folder folder = all.get(id);
		if (folder == null) {
			throw new ApiException(HttpStatus.NOT_FOUND, "not_found");
		}
		return folder;
	}

	/** Gives the name without spaces around it. */
	private static String checkName(String name) {
		String checked = name == null ? "" : Texts.storable(name).strip();
		if (checked.isEmpty()) {
			throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "name_required");
		}
		if (checked.length() > MAX_NAME_LENGTH) {
			throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "name_too_long");
		}
		return checked;
	}

	/** Databases keep times with different precision. All of them can keep milliseconds. */
	private static Instant now() {
		return Instant.now().truncatedTo(ChronoUnit.MILLIS);
	}
}
