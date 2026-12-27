package app.scribe.folders;

import java.util.UUID;

/** A folder as the API sends it. "noteCount" leaves out the notes in its subfolders. */
record FolderSummary(UUID id, String name, UUID parentId, long noteCount) {

	static FolderSummary of(Folder folder, long noteCount) {
		return new FolderSummary(folder.getId(), folder.getName(), folder.getParentId(), noteCount);
	}
}
