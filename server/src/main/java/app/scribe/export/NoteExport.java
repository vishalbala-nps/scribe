package app.scribe.export;

import app.scribe.folders.Folder;
import app.scribe.folders.FolderRepository;
import app.scribe.notes.Note;
import app.scribe.notes.NoteRepository;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.springframework.stereotype.Service;

/** Writes all notes of a person into a zip, one file for each note. */
@Service
class NoteExport {

	private final NoteRepository notes;
	private final FolderRepository folders;

	NoteExport(NoteRepository notes, FolderRepository folders) {
		this.notes = notes;
		this.folders = folders;
	}

	/** The ID of every note, and the path of its file in the zip. */
	Map<UUID, String> paths(String userId) {
		// The oldest folder keeps its name if two have the same one, as with notes.
		List<Folder> oldestFirst = folders.findAllByOwnerId(userId).stream()
				.sorted(Comparator.comparing(Folder::getCreatedAt).thenComparing(Folder::getId)).toList();
		return ExportNames.paths(oldestFirst, notes.titles(userId));
	}

	/**
	 * Reads and writes one note after the other, so that the texts are never in memory
	 * all together. There is no transaction around it, so a slow download does not keep
	 * a connection to the database.
	 */
	void write(String userId, Map<UUID, String> paths, OutputStream out) throws IOException {
		// Not closed after an error, because closing writes the end of the zip. It would
		// open without a complaint, although notes are missing.
		ZipOutputStream zip = new ZipOutputStream(out, StandardCharsets.UTF_8);
		for (var path : paths.entrySet()) {
			Optional<Note> note = notes.findByIdAndOwnerId(path.getKey(), userId);
			if (note.isEmpty()) {
				continue; // Deleted since the download started.
			}
			zip.putNextEntry(new ZipEntry(path.getValue()));
			zip.write(note.get().getContent().getBytes(StandardCharsets.UTF_8));
			zip.closeEntry();
		}
		zip.close();
	}
}
