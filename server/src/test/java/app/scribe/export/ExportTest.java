package app.scribe.export;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.HttpMethod.GET;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scribe.ApiTest;
import app.scribe.account.User;
import app.scribe.folders.Folder;
import app.scribe.notes.Note;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.system.CapturedOutput;

public class ExportTest extends ApiTest {

	/** The files in a zip, with their texts. */
	public static Map<String, String> unzip(byte[] zip) throws IOException {
		Map<String, String> files = new LinkedHashMap<>();
		try (var in = new ZipInputStream(new ByteArrayInputStream(zip))) {
			for (var file = in.getNextEntry(); file != null; file = in.getNextEntry()) {
				String text = new String(in.readAllBytes(), StandardCharsets.UTF_8);
				assertThat(files.put(file.getName(), text)).as("a file with the same name").isNull();
			}
		}
		return files;
	}

	private Map<String, String> export(User person) throws Exception {
		return unzip(ask(person, GET, "/api/v1/export", null).andExpect(status().isOk())
				.andReturn().getResponse().getContentAsByteArray());
	}

	@Test
	void everyNoteIsAFileInItsFolder() throws Exception {
		User anna = newUser();
		Folder travel = newFolder(anna, "Travel");
		Folder japan = newFolder(anna, travel.getId(), "Japan 🏕");
		newFolder(anna, "Empty");
		save(new Note(anna.getId(), null, "Loose", "# Zoë\n🏕", NOW));
		save(new Note(anna.getId(), japan.getId(), "Kyoto", "x".repeat(1_000_000), NOW));
		save(new Note(anna.getId(), travel.getId(), null, null, NOW));

		assertThat(export(anna)).isEqualTo(Map.of(
				"Loose.md", "# Zoë\n🏕",
				"Travel/Japan 🏕/Kyoto.md", "x".repeat(1_000_000),
				"Travel/Untitled.md", ""));
	}

	@Test
	void theAnswerIsAFileToSaveAndIsNotStoredOnTheWay() throws Exception {
		ask(newUser(), GET, "/api/v1/export", null)
				.andExpect(header().string("Content-Type", "application/zip"))
				.andExpect(header().string("Content-Disposition", "attachment; filename=\"scribe-notes.zip\""))
				.andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")));
	}

	@Test
	void theOldestNoteAndTheOldestFolderKeepTheirNames() throws Exception {
		User anna = newUser();
		Folder newer = save(new Folder(anna.getId(), null, "Work", NOW.plusSeconds(1)));
		Folder older = save(new Folder(anna.getId(), null, "Work", NOW));
		save(new Note(anna.getId(), newer.getId(), "A", "newer folder", NOW));
		save(new Note(anna.getId(), older.getId(), "A", "newer", NOW.plusSeconds(1)));
		save(new Note(anna.getId(), older.getId(), "A", "older", NOW));

		assertThat(export(anna)).isEqualTo(Map.of("Work/A.md", "older", "Work/A (2).md", "newer",
				"Work (2)/A.md", "newer folder"));
	}

	@Test
	void withoutNotesTheZipIsEmpty() throws Exception {
		assertThat(export(newUser())).isEmpty();
	}

	@Test
	void theZipHasAsManyFilesAsTheListHasNotes() throws Exception {
		User anna = newUser();
		Folder folder = newFolder(anna, "Work");
		for (int i = 0; i < 60; i++) {
			newNote(anna, i % 2 == 0 ? null : folder.getId(), "Note " + i % 7, NOW);
		}

		assertThat(export(anna)).hasSize(60);
		ask(anna, GET, "/api/v1/notes?limit=100", null).andExpect(jsonPath("$.items.length()").value(60));
	}

	@Test
	void theLogHasNoTitlesAndNoTexts(CapturedOutput output) throws Exception {
		User anna = newUser();
		save(new Note(anna.getId(), newFolder(anna, "secret folder").getId(), "secret title", "secret text", NOW));

		assertThat(export(anna)).hasSize(1);

		assertThat(output).doesNotContain("secret");
	}
}
