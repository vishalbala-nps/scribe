package app.scribe.export;

import app.scribe.folders.Folder;
import app.scribe.notes.NoteTitle;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Turns titles and names of folders into names of files that work on every system. */
final class ExportNames {

	/** Most systems refuse names over 255 bytes. This leaves room for a number. */
	private static final int MAX_NAME_BYTES = 200;
	/** A path in a zip has at most 65,535 bytes. */
	private static final int MAX_LEVELS = 100;

	private ExportNames() {
	}

	private record Name(String base, String extension) {

		/** Windows and macOS treat names as equal if this is equal. */
		String comparable() {
			return Normalizer.normalize(base + extension, Normalizer.Form.NFC).toLowerCase(Locale.ROOT);
		}
	}

	/**
	 * A path for every note. No two notes ever get the same path. A note goes to the top
	 * level if its folder is missing, in a loop or too deep, so that no note is left out.
	 */
	static Map<UUID, String> paths(List<Folder> folders, List<NoteTitle> notes) {
		Map<UUID, List<Folder>> foldersIn = new HashMap<>();
		for (Folder folder : folders) {
			foldersIn.computeIfAbsent(folder.getParentId(), id -> new ArrayList<>()).add(folder);
		}

		// From the top level down. Null is the top level. A folder in a loop is never reached.
		List<UUID> places = new ArrayList<>();
		places.add(null);
		int start = 0;
		for (int level = 0; level < MAX_LEVELS; level++) {
			int end = places.size();
			for (UUID place : places.subList(start, end).toArray(UUID[]::new)) {
				foldersIn.getOrDefault(place, List.of()).forEach(folder -> places.add(folder.getId()));
			}
			start = end;
		}

		Set<UUID> reached = new HashSet<>(places);
		Map<UUID, List<NoteTitle>> notesIn = new HashMap<>();
		for (NoteTitle note : notes) {
			UUID place = reached.contains(note.folderId()) ? note.folderId() : null;
			notesIn.computeIfAbsent(place, id -> new ArrayList<>()).add(note);
		}

		Map<UUID, String> result = new LinkedHashMap<>(); // Keeps the order: folder by folder.
		Map<UUID, String> pathOf = new HashMap<>();
		pathOf.put(null, "");
		for (UUID place : places) {
			List<Folder> foldersHere = foldersIn.getOrDefault(place, List.of());
			List<NoteTitle> notesHere = notesIn.getOrDefault(place, List.of());
			// Folders and notes share the names of a place: a folder can be called "x.md".
			List<Name> wanted = new ArrayList<>();
			foldersHere.forEach(folder -> wanted.add(new Name(safe(folder.getName()), "")));
			notesHere.forEach(note -> wanted.add(new Name(safe(note.title()), ".md")));
			List<String> names = unique(wanted);
			for (int i = 0; i < foldersHere.size(); i++) {
				pathOf.put(foldersHere.get(i).getId(), pathOf.get(place) + names.get(i) + "/");
			}
			for (int i = 0; i < notesHere.size(); i++) {
				result.put(notesHere.get(i).id(), pathOf.get(place) + names.get(foldersHere.size() + i));
			}
		}
		return result;
	}

	/**
	 * The first use of a name keeps it. Later ones get " (2)", " (3)" and so on, but
	 * never a name that something else has anyway.
	 */
	private static List<String> unique(List<Name> wanted) {
		Set<String> original = new HashSet<>();
		wanted.forEach(name -> original.add(name.comparable()));
		Set<String> used = new HashSet<>();
		// The next number to try, so that many equal names do not start at 2 each time.
		Map<String, Integer> next = new HashMap<>();
		List<String> result = new ArrayList<>();
		for (Name first : wanted) {
			Name name = first;
			int number = next.getOrDefault(first.comparable(), 2);
			while (used.contains(name.comparable()) || (name != first && original.contains(name.comparable()))) {
				name = new Name(first.base() + " (" + number++ + ")", first.extension());
			}
			next.put(first.comparable(), number);
			used.add(name.comparable());
			result.add(name.base() + name.extension());
		}
		return result;
	}

	/** Without characters that a system refuses, that could lead to another folder, or half emojis (Cs). */
	private static String safe(String name) {
		String safe = name.replaceAll("[/\\\\:*?\"<>|\\x00-\\x1f\\p{Cs}]", "_").strip();
		if (safe.matches("\\.*")) {
			return "Untitled";
		}
		StringBuilder result = new StringBuilder();
		int bytes = 0;
		for (int character : safe.codePoints().toArray()) {
			String text = Character.toString(character);
			bytes += text.getBytes(StandardCharsets.UTF_8).length;
			if (bytes > MAX_NAME_BYTES) {
				break;
			}
			result.append(text);
		}
		return result.toString();
	}
}
