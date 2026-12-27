package app.scribe.export;

import static org.assertj.core.api.Assertions.assertThat;

import app.scribe.folders.Folder;
import app.scribe.notes.NoteTitle;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

/** The first six tests are the same as for the live website. */
class ExportNamesTest {

	private static NoteTitle note(String title, UUID folderId) {
		return new NoteTitle(UUID.randomUUID(), title, folderId);
	}

	private static Folder folder(String name, UUID parentId) {
		return new Folder("anna", parentId, name, Instant.EPOCH);
	}

	private static List<String> paths(List<Folder> folders, List<NoteTitle> notes) {
		var paths = ExportNames.paths(folders, notes);
		assertThat(paths).hasSameSizeAs(notes);
		return notes.stream().map(note -> paths.get(note.id())).toList();
	}

	private static List<String> files(String... titles) {
		return paths(List.of(), List.of(titles).stream().map(title -> note(title, null)).toList());
	}

	@Test
	void repeatedNamesGetANumber() {
		assertThat(files("Work", "work", "WORK")).containsExactly("Work.md", "work (2).md", "WORK (3).md");
	}

	@Test
	void aTitleThatLooksLikeAGeneratedOneIsNotUsedTwice() {
		assertThat(files("A", "A", "A (2)")).containsExactly("A.md", "A (3).md", "A (2).md");
	}

	@Test
	void unsafeAndEmptyNamesAreReplaced() {
		assertThat(files("a/b", "..", "", ".")).containsExactly(
				"a_b.md", "Untitled.md", "Untitled (2).md", "Untitled (3).md");
		assertThat(files("../../x", "C:\\x", "a\nb\0c", " * ")).containsExactly(
				".._.._x.md", "C__x.md", "a_b_c.md", "_.md");
	}

	@Test
	void veryLongNamesAreShortenedAndKeptApart() {
		List<String> names = files("é".repeat(500), "é".repeat(500), "x" + "🏕".repeat(249));

		assertThat(names).doesNotHaveDuplicates().allSatisfy(name ->
				assertThat(name.getBytes(StandardCharsets.UTF_8)).hasSizeBetween(195, 254));
		// Shortened between two emojis, not in the middle of one.
		assertThat(names.get(2)).isEqualTo("x" + "🏕".repeat(49) + ".md");
	}

	@Test
	void foldersWithTheSameNameAreKeptApartAndAlsoAFolderAndANote() {
		Folder first = folder("Work", null);
		Folder second = folder("Work", null);

		assertThat(paths(List.of(first, second, folder("x.md", null)),
				List.of(note("A", first.getId()), note("A", second.getId()), note("x", null))))
				.containsExactly("Work/A.md", "Work (2)/A.md", "x (2).md");
	}

	@Test
	void notesInALoopOrInAMissingFolderGoToTheTopLevel() {
		Folder a = folder("A", null);
		Folder b = folder("B", a.getId());
		ReflectionTestUtils.setField(a, "parentId", b.getId());
		Folder c = folder("C", UUID.randomUUID());

		assertThat(paths(List.of(a, b, c), List.of(note("Loop", a.getId()), note("Orphan", c.getId()),
				note("Gone", UUID.randomUUID())))).containsExactly("Loop.md", "Orphan.md", "Gone.md");
	}

	@Test
	void foldersInsideFoldersBecomeAPath() {
		Folder travel = folder("Travel", null);
		Folder year = folder("2026/27", travel.getId());
		Folder japan = folder("..", year.getId());

		assertThat(paths(List.of(japan, year, travel), List.of(note("Kyoto", japan.getId()), note("Kyoto", null))))
				.containsExactly("Travel/2026_27/Untitled/Kyoto.md", "Kyoto.md");
	}

	@Test
	void theFilesAreSortedByFolderAndThenByAge() {
		Folder work = folder("Work", null);
		var notes = List.of(note("1", work.getId()), note("2", null), note("3", work.getId()), note("4", null));

		assertThat(ExportNames.paths(List.of(work), notes).values())
				.containsExactly("2.md", "4.md", "Work/1.md", "Work/3.md");
	}

	/** The same letter can be one character, or a letter and an accent. */
	@Test
	void lettersThatLookTheSameAreTheSameName() {
		assertThat(files("Caf\u00e9", "cafe\u0301")).containsExactly("Caf\u00e9.md", "cafe\u0301 (2).md");
	}

	/** Java refuses to write half an emoji into a zip. */
	@Test
	void halfAnEmojiIsReplaced() {
		assertThat(files("a\ud83c", "\udfd5b", "🏕")).containsExactly("a_.md", "_b.md", "🏕.md");
	}

	/** A name in a zip has at most 65,535 bytes. */
	@Test
	void notesThatAreTooDeepGoToTheTopLevel() {
		List<Folder> folders = new ArrayList<>();
		List<NoteTitle> notes = new ArrayList<>();
		UUID parent = null;
		for (int level = 1; level <= 500; level++) {
			folders.add(folder("x".repeat(255), parent));
			parent = folders.get(level - 1).getId();
			notes.add(note("Level " + level, parent));
		}

		List<String> paths = paths(folders, notes);

		assertThat(paths).allSatisfy(path -> assertThat(path.length()).isLessThan(65_535));
		assertThat(paths.get(99)).endsWith("/Level 100.md");
		assertThat(paths.get(499)).isEqualTo("Level 500.md");
	}

	@Test
	void manyEqualNamesAreStillFast() {
		String[] untitled = new String[20_000];
		java.util.Arrays.fill(untitled, "");

		long start = System.nanoTime();
		assertThat(files(untitled)).doesNotHaveDuplicates().contains("Untitled (20000).md");
		assertThat(System.nanoTime() - start).isLessThan(3_000_000_000L);
	}
}
