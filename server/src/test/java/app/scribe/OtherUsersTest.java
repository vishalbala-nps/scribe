package app.scribe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scribe.account.User;
import app.scribe.export.ExportTest;
import app.scribe.folders.Folder;
import app.scribe.folders.FolderRepository;
import app.scribe.notes.Note;
import app.scribe.notes.NoteRepository;
import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Map;
import java.util.TreeSet;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/** Nobody can read, change or even detect what belongs to somebody else. */
class OtherUsersTest extends ApiTest {

	/** Every address with an ID, and a body that would work for the owner. */
	private static final Map<String, String> ADDRESSES = Map.of(
			"GET /api/v1/notes/{id}", "",
			"PATCH /api/v1/notes/{id}", "{\"title\":\"Stolen\",\"content\":\"Stolen\",\"pinned\":true,\"version\":0}",
			"PUT /api/v1/notes/{id}/folder", "{\"folderId\":null}",
			"DELETE /api/v1/notes/{id}", "",
			"PATCH /api/v1/folders/{id}", "{\"name\":\"Stolen\"}",
			"PUT /api/v1/folders/{id}/parent", "{\"parentId\":null}",
			"DELETE /api/v1/folders/{id}", "");

	@Autowired
	private NoteRepository notes;

	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping mapping;

	/** If this fails, a new address needs to be added to the list above. */
	@Test
	void theListAboveIsComplete() {
		var addresses = new TreeSet<String>();
		mapping.getHandlerMethods().keySet().forEach(address -> address.getPatternValues().stream()
				.filter(pattern -> pattern.contains("{"))
				.forEach(pattern -> address.getMethodsCondition().getMethods()
						.forEach(method -> addresses.add(method + " " + pattern))));

		assertThat(addresses).isEqualTo(new TreeSet<>(ADDRESSES.keySet()));
	}

	@Test
	void whatBelongsToSomebodyElseLooksLikeItDoesNotExist() throws Exception {
		User anna = newUser();
		User ben = newUser();
		Folder folder = newFolder(anna, newFolder(anna, "Work").getId(), "Private");
		Note note = newNote(anna, folder.getId(), "Private", NOW);

		for (var address : ADDRESSES.entrySet()) {
			String[] parts = address.getKey().split(" ");
			HttpMethod method = HttpMethod.valueOf(parts[0]);
			String body = address.getValue().isEmpty() ? null : address.getValue();
			UUID annas = parts[1].contains("/folders/") ? folder.getId() : note.getId();

			String missing = ask(ben, method, parts[1].replace("{id}", UUID.randomUUID().toString()), body)
					.andExpect(status().isNotFound())
					.andExpect(jsonPath("$.code").value("not_found"))
					.andReturn().getResponse().getContentAsString();
			ask(ben, method, parts[1].replace("{id}", annas.toString()), body)
					.andExpect(status().isNotFound())
					.andExpect(content().string(missing));
		}

		assertThat(stored(note.getId())).usingRecursiveComparison().ignoringFields("owner", "folder").isEqualTo(note);
		Folder stored = transaction.execute(status -> entities.find(Folder.class, folder.getId()));
		assertThat(stored).usingRecursiveComparison().ignoringFields("owner", "parent").isEqualTo(folder);
	}

	/** The answer "conflict" would show that the note exists, and what is in it. */
	@Test
	void anotherUsersNoteIsNeverAConflict() throws Exception {
		Note note = newNote(newUser(), null, "Private", NOW);
		User ben = newUser();

		for (int version : new int[] {0, 1, -1}) {
			ask(ben, HttpMethod.PATCH, "/api/v1/notes/" + note.getId(), "{\"title\":\"Mine\",\"version\":" + version + "}")
					.andExpect(status().isNotFound())
					.andExpect(jsonPath("$.code").value("not_found"))
					.andExpect(jsonPath("$.note").doesNotExist());
		}
	}

	/** In a request, the answer 404 would undo such a change. This looks at the commands alone. */
	@Test
	void theCommandsForAStarAndAMoveNeedTheRightUser() {
		User anna = newUser();
		Folder folder = newFolder(anna, "Private");
		Note note = newNote(anna, folder.getId(), "Private", NOW);
		String ben = newUser().getId();

		transaction.executeWithoutResult(status -> {
			notes.star(note.getId(), ben, true);
			notes.move(note.getId(), ben, null);
		});

		Note stored = stored(note.getId());
		assertThat(stored.isPinned()).isFalse();
		assertThat(stored.getFolderId()).isEqualTo(folder.getId());
	}

	@Test
	void nothingCanBePutIntoAnotherUsersFolder() throws Exception {
		User ben = newUser();
		Note bensNote = newNote(ben, null, "Mine", NOW);
		Folder bensFolder = newFolder(ben, "Mine");
		Folder annasFolder = newFolder(newUser(), "Private");

		for (UUID folder : new UUID[] {annasFolder.getId(), UUID.randomUUID()}) {
			String body = "{\"folderId\":\"" + folder + "\"}";
			ask(ben, HttpMethod.POST, "/api/v1/notes", body)
					.andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("not_found"));
			ask(ben, HttpMethod.PUT, "/api/v1/notes/" + bensNote.getId() + "/folder", body)
					.andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("not_found"));
			ask(ben, HttpMethod.POST, "/api/v1/folders", "{\"name\":\"Mine too\",\"parentId\":\"" + folder + "\"}")
					.andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("not_found"));
			ask(ben, HttpMethod.PUT, "/api/v1/folders/" + bensFolder.getId() + "/parent",
					"{\"parentId\":\"" + folder + "\"}")
					.andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("not_found"));
		}

		assertThat(stored(bensNote.getId()).getFolderId()).isNull();
		ask(ben, HttpMethod.GET, "/api/v1/notes", null).andExpect(jsonPath("$.items.length()").value(1));
		ask(ben, HttpMethod.GET, "/api/v1/folders", null)
				.andExpect(jsonPath("$.folders.length()").value(1))
				.andExpect(jsonPath("$.folders[0].parentId").isEmpty());
	}

	@Test
	void theListsNeverShowWhatBelongsToSomebodyElse() throws Exception {
		User anna = newUser();
		User ben = newUser();
		Folder annasFolder = newFolder(anna, "Private");
		newNote(anna, annasFolder.getId(), "Private", NOW);
		newNote(anna, null, "Also private", NOW);
		newNote(ben, null, "Mine", NOW);

		ask(ben, HttpMethod.GET, "/api/v1/notes?userId=" + anna.getId(), null)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.items.length()").value(1))
				.andExpect(jsonPath("$.items[0].title").value("Mine"));
		ask(ben, HttpMethod.GET, "/api/v1/notes?folderId=" + annasFolder.getId(), null)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.items.length()").value(0));
		ask(ben, HttpMethod.GET, "/api/v1/notes?folderId=root", null)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.items.length()").value(1))
				.andExpect(jsonPath("$.items[0].title").value("Mine"));
		// All notes contain "text of".
		ask(ben, HttpMethod.GET, "/api/v1/notes?q=text of", null)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.items.length()").value(1))
				.andExpect(jsonPath("$.items[0].title").value("Mine"));
		ask(ben, HttpMethod.GET, "/api/v1/notes?q=private&folderId=" + annasFolder.getId(), null)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.items.length()").value(0));
		ask(ben, HttpMethod.GET, "/api/v1/folders?userId=" + anna.getId(), null)
				.andExpect(status().isOk())
				.andExpect(content().json("{\"folders\":[],\"noteCount\":1}"));
	}

	@Test
	void anExportNeverContainsWhatBelongsToSomebodyElse() throws Exception {
		User anna = newUser();
		User ben = newUser();
		newNote(anna, newFolder(anna, "Private").getId(), "Private", NOW);
		newNote(anna, null, "Loose", NOW);
		newNote(ben, newFolder(ben, "Work").getId(), "Mine", NOW);

		byte[] zip = ask(ben, HttpMethod.GET, "/api/v1/export?userId=" + anna.getId(), null)
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();

		assertThat(ExportTest.unzip(zip)).isEqualTo(Map.of("Work/Mine.md", "Text of Mine"));
	}

	/** A query without the user would reach everybody's data. "save" gets the owner in the note. */
	@ParameterizedTest
	@ValueSource(classes = {NoteRepository.class, FolderRepository.class})
	void everyQueryAsksForTheUser(Class<?> repository) {
		Method[] queries = Arrays.stream(repository.getMethods())
				.filter(method -> !method.getName().equals("save")).toArray(Method[]::new);

		assertThat(queries).isNotEmpty().allSatisfy(method -> assertThat(method.getParameters())
				.anyMatch(parameter -> parameter.getType() == String.class
						&& (parameter.getName().equals("userId") || parameter.getName().equals("ownerId"))));
	}
}
