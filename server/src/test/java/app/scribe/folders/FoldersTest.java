package app.scribe.folders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.springframework.http.HttpMethod.DELETE;
import static org.springframework.http.HttpMethod.GET;
import static org.springframework.http.HttpMethod.PATCH;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.http.HttpMethod.PUT;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scribe.ApiTest;
import app.scribe.account.User;
import app.scribe.notes.Note;
import app.scribe.notes.NoteRepository;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

class FoldersTest extends ApiTest {

	private static final String FOLDERS = "/api/v1/folders";
	private static final int ROUNDS = 50;

	@MockitoSpyBean
	private FolderRepository folders;

	@Autowired
	private FolderService service;

	@Autowired
	private NoteRepository notes;

	private User anna;

	@BeforeEach
	void aNewPerson() {
		anna = newUser();
	}

	private ResultActions create(String name, UUID parentId) throws Exception {
		String parent = parentId == null ? "" : ",\"parentId\":\"" + parentId + "\"";
		return ask(anna, POST, FOLDERS, "{\"name\":\"" + name + "\"" + parent + "}");
	}

	private ResultActions rename(Folder folder, String name) throws Exception {
		return ask(anna, PATCH, FOLDERS + "/" + folder.getId(), "{\"name\":\"" + name + "\"}");
	}

	private ResultActions move(Folder folder, UUID parentId) throws Exception {
		String parent = parentId == null ? "null" : "\"" + parentId + "\"";
		return ask(anna, PUT, FOLDERS + "/" + folder.getId() + "/parent", "{\"parentId\":" + parent + "}");
	}

	private ResultActions delete(Folder folder) throws Exception {
		return ask(anna, DELETE, FOLDERS + "/" + folder.getId(), null);
	}

	private ResultActions list() throws Exception {
		return ask(anna, GET, FOLDERS, null).andExpect(status().isOk());
	}

	private Folder storedFolder(UUID id) {
		return transaction.execute(status -> entities.find(Folder.class, id));
	}

	// List

	@Test
	void whoeverHasNothingGetsAnEmptyList() throws Exception {
		list().andExpect(content().json("{\"folders\":[],\"noteCount\":0}"));
	}

	@Test
	void theListHasEveryFolderByNameWithTheNumberOfItsNotes() throws Exception {
		Folder work = newFolder(anna, "work");
		Folder home = newFolder(anna, "Home");
		Folder trips = newFolder(anna, work.getId(), "Trips");
		newNote(anna, work.getId(), "One", NOW);
		newNote(anna, trips.getId(), "Two", NOW);
		newNote(anna, trips.getId(), "Three", NOW);
		newNote(anna, null, "In no folder", NOW);

		// The notes of a subfolder are not counted again in the folder around it.
		list().andExpect(content().json("""
				{"folders":[
					{"id":"%s","name":"Home","parentId":null,"noteCount":0},
					{"id":"%s","name":"Trips","parentId":"%s","noteCount":2},
					{"id":"%s","name":"work","parentId":null,"noteCount":1}
				],"noteCount":4}""".formatted(home.getId(), trips.getId(), work.getId(), work.getId()),
				org.springframework.test.json.JsonCompareMode.STRICT));
	}

	// Create and rename

	@Test
	void foldersCanBeCreatedInsideEachOther() throws Exception {
		UUID parent = null;
		for (String name : new String[] {"Travel", "2026", "Zoë's café 🏕"}) {
			String answer = create(name, parent)
					.andExpect(status().isCreated())
					.andExpect(jsonPath("$.name").value(name))
					.andExpect(jsonPath("$.parentId").value(parent == null ? null : parent.toString()))
					.andExpect(jsonPath("$.noteCount").value(0))
					.andReturn().getResponse().getContentAsString();
			UUID id = UUID.fromString(JsonPath.read(answer, "$.id"));
			assertThat(storedFolder(id).getOwnerId()).isEqualTo(anna.getId());
			assertThat(storedFolder(id).getParentId()).isEqualTo(parent);
			assertThat(storedFolder(id).getName()).isEqualTo(name);
			parent = id;
		}
	}

	@Test
	void aFolderCanBeRenamed() throws Exception {
		Folder work = newFolder(anna, "Work");
		Folder trips = newFolder(anna, work.getId(), "Trips");
		newNote(anna, trips.getId(), "Packing", NOW);

		rename(trips, "  Holidays ")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(trips.getId().toString()))
				.andExpect(jsonPath("$.name").value("Holidays"))
				.andExpect(jsonPath("$.parentId").value(work.getId().toString()))
				.andExpect(jsonPath("$.noteCount").value(1));

		assertThat(storedFolder(trips.getId()).getName()).isEqualTo("Holidays");
		assertThat(storedFolder(trips.getId()).getParentId()).isEqualTo(work.getId());
	}

	@Test
	void twoFoldersCanHaveTheSameName() throws Exception {
		create("Work", null).andExpect(status().isCreated());
		create("Work", null).andExpect(status().isCreated());

		list().andExpect(jsonPath("$.folders.length()").value(2));
	}

	/** The character with the number 0 is invisible, and PostgreSQL cannot store it. */
	@Test
	void theCharacterZeroIsLeftOutOfAName() throws Exception {
		Folder work = newFolder(anna, "Work");

		create("Tr\\u0000ips", null).andExpect(status().isCreated()).andExpect(jsonPath("$.name").value("Trips"));
		rename(work, "\\u0000 Jobs\\ud83c").andExpect(status().isOk());

		assertThat(storedFolder(work.getId()).getName()).startsWith("Jobs");
	}

	@ParameterizedTest
	@ValueSource(strings = {"{}", "{\"name\":null}", "{\"name\":\"\"}", "{\"name\":\" \\n\\t \"}", "{\"name\":\" \\u0000 \"}"})
	void aNameIsRequired(String body) throws Exception {
		Folder work = newFolder(anna, "Work");

		ask(anna, POST, FOLDERS, body)
				.andExpect(status().is(422)).andExpect(jsonPath("$.code").value("name_required"));
		ask(anna, PATCH, FOLDERS + "/" + work.getId(), body)
				.andExpect(status().is(422)).andExpect(jsonPath("$.code").value("name_required"));

		list().andExpect(jsonPath("$.folders.length()").value(1)).andExpect(jsonPath("$.folders[0].name").value("Work"));
	}

	@Test
	void aNameHasAtMost255Characters() throws Exception {
		Folder work = newFolder(anna, "Work");
		String longest = "é".repeat(255);

		create(" " + longest + " ", null).andExpect(status().isCreated()).andExpect(jsonPath("$.name").value(longest));
		rename(work, longest).andExpect(status().isOk());
		create(longest + "e", null)
				.andExpect(status().is(422)).andExpect(jsonPath("$.code").value("name_too_long"));
		rename(work, longest + "e")
				.andExpect(status().is(422)).andExpect(jsonPath("$.code").value("name_too_long"));
	}

	@Test
	void aDeletedUserCannotCreateAFolder() throws Exception {
		createWhileDeleted(anna, "/api/v1/folders", "{\"name\":\"Late\"}")
				.andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.code").value("unauthorized"));
	}

	// Move

	@Test
	void aFolderMovesWithEverythingInsideAndBackToTheTop() throws Exception {
		Folder work = newFolder(anna, "Work");
		Folder travel = newFolder(anna, "Travel");
		Folder japan = newFolder(anna, travel.getId(), "Japan");
		newNote(anna, travel.getId(), "Packing", NOW);

		move(travel, work.getId())
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.name").value("Travel"))
				.andExpect(jsonPath("$.parentId").value(work.getId().toString()))
				.andExpect(jsonPath("$.noteCount").value(1));
		assertThat(storedFolder(travel.getId()).getParentId()).isEqualTo(work.getId());
		assertThat(storedFolder(japan.getId()).getParentId()).isEqualTo(travel.getId());

		move(travel, null).andExpect(status().isOk()).andExpect(jsonPath("$.parentId").isEmpty());
		assertThat(storedFolder(travel.getId()).getParentId()).isNull();
	}

	/** Null is the top level. A field that is missing is a mistake. */
	@ParameterizedTest
	@ValueSource(strings = {"{}", "{\"parent\":null}", "{\"folderId\":null}"})
	void aMoveSaysWhereTo(String body) throws Exception {
		Folder work = newFolder(anna, "Work");
		Folder travel = newFolder(anna, work.getId(), "Travel");

		ask(anna, PUT, FOLDERS + "/" + travel.getId() + "/parent", body)
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("bad_request"));

		assertThat(storedFolder(travel.getId()).getParentId()).isEqualTo(work.getId());
	}

	@Test
	void aFolderCannotMoveIntoItselfOrAnythingInsideIt() throws Exception {
		Folder top = newFolder(anna, "Top");
		Folder child = newFolder(anna, top.getId(), "Child");
		Folder grandchild = newFolder(anna, child.getId(), "Grandchild");

		for (Folder target : List.of(top, child, grandchild)) {
			move(top, target.getId())
					.andExpect(status().is(422)).andExpect(jsonPath("$.code").value("folder_cycle"));
		}

		assertThat(storedFolder(top.getId()).getParentId()).isNull();
		// The other way round is fine.
		move(grandchild, top.getId()).andExpect(status().isOk());
	}

	// Delete

	@Test
	void deletingRemovesEverythingInsideAndNothingElse() throws Exception {
		Folder work = newFolder(anna, "Work");
		Folder travel = newFolder(anna, work.getId(), "Travel");
		Folder year = newFolder(anna, travel.getId(), "2026");
		Folder japan = newFolder(anna, year.getId(), "Japan");
		Folder peru = newFolder(anna, year.getId(), "Peru");
		List<Note> inside = List.of(newNote(anna, travel.getId(), "Packing", NOW), newNote(anna, japan.getId(), "Tokyo", NOW),
				newNote(anna, japan.getId(), "Kyoto", NOW), newNote(anna, peru.getId(), "Lima", NOW));
		Note around = newNote(anna, work.getId(), "Around it", NOW);
		Note loose = newNote(anna, null, "In no folder", NOW);

		delete(travel).andExpect(status().isNoContent()).andExpect(content().string(""));

		for (Folder folder : List.of(travel, year, japan, peru)) {
			assertThat(storedFolder(folder.getId())).isNull();
		}
		for (Note note : inside) {
			assertThat(stored(note.getId())).isNull();
		}
		assertThat(storedFolder(work.getId())).isNotNull();
		assertThat(stored(around.getId())).isNotNull();
		assertThat(stored(loose.getId())).isNotNull();
		delete(travel).andExpect(status().isNotFound());
	}

	@Test
	void ifDeletingFailsHalfwayNothingIsDeleted() throws Exception {
		Folder top = newFolder(anna, "Top");
		Folder child = newFolder(anna, top.getId(), "Child");
		Note note = newNote(anna, child.getId(), "Keep me", NOW);
		// The last of the steps.
		doThrow(new DataAccessResourceFailureException("secret")).when(folders).delete(eq(top.getId()), any());

		delete(top).andExpect(status().isInternalServerError());

		assertThat(storedFolder(child.getId())).isNotNull();
		assertThat(stored(note.getId())).isNotNull();
	}

	// At the same moment

	@Test
	void oppositeMovesNeverMakeALoop() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Folder a = newFolder(anna, "A");
			Folder b = newFolder(anna, "B");

			assertThat(together(() -> move(a, b.getId()), () -> move(b, a.getId())))
					.containsExactlyInAnyOrder(200, 422);
		}
	}

	@Test
	void aFolderThatWasMovedOutInTimeIsNotDeleted() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Folder top = newFolder(anna, "Top");
			Folder child = newFolder(anna, top.getId(), "Child");
			Note note = newNote(anna, child.getId(), "Precious", NOW);

			List<Integer> answers = together(() -> delete(top), () -> move(child, null));

			assertThat(answers.get(0)).isEqualTo(204);
			assertThat(answers.get(1)).isIn(200, 404);
			boolean moved = answers.get(1) == 200;
			assertThat(storedFolder(child.getId()) != null).isEqualTo(moved);
			assertThat(stored(note.getId()) != null).isEqualTo(moved);
		}
	}

	@Test
	void aNoteThatMovesBetweenTwoDeletedFoldersIsDeleted() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Folder top = newFolder(anna, "Top");
			Folder one = newFolder(anna, top.getId(), "One");
			Folder two = newFolder(anna, top.getId(), "Two");
			Note note = newNote(anna, one.getId(), "Moving", NOW);

			List<Integer> answers = together(() -> delete(top), () -> ask(anna, PUT,
					"/api/v1/notes/" + note.getId() + "/folder", "{\"folderId\":\"" + two.getId() + "\"}"));

			assertThat(answers.get(0)).isEqualTo(204);
			assertThat(answers.get(1)).isIn(200, 404);
			assertThat(stored(note.getId())).isNull();
			assertThat(storedFolder(top.getId())).isNull();
		}
	}

	@Test
	void aNoteIsNeverLeftBehindInADeletedFolder() throws Exception {
		for (int round = 0; round < ROUNDS; round++) {
			Folder folder = newFolder(anna, "Going");

			List<Integer> answers = together(() -> delete(folder), () -> ask(anna, POST, "/api/v1/notes",
					"{\"folderId\":\"" + folder.getId() + "\"}"));

			assertThat(answers.get(0)).isEqualTo(204);
			// Not 401, which would sign the person out.
			assertThat(answers.get(1)).isIn(201, 404);
			list().andExpect(content().json("{\"folders\":[],\"noteCount\":0}"));
		}
	}

	/** Autosave takes no lock. It gets a clear answer, and the note does not come back. */
	@ParameterizedTest
	@ValueSource(strings = {"note", "folder"})
	void aTextThatIsSavedDuringTheDeleteIsNotFound(String deleted) throws Exception {
		Folder top = newFolder(anna, "Top");
		Folder child = newFolder(anna, top.getId(), "Child");
		Note note = newNote(anna, child.getId(), "Typing", NOW);
		var autosave = Executors.newSingleThreadExecutor();
		try {
			// The delete has happened, but its transaction is still open. The other
			// request still sees the note, and has to wait when it wants to save.
			Future<Integer> answer = transaction.execute(status -> {
				if (deleted.equals("note")) {
					notes.delete(note.getId(), anna.getId());
				}
				else {
					service.delete(anna.getId(), top.getId());
				}
				Future<Integer> saving = autosave.submit(() -> ask(anna, PATCH, "/api/v1/notes/" + note.getId(),
						"{\"content\":\"typed\",\"version\":0}").andReturn().getResponse().getStatus());
				assertThatThrownBy(() -> saving.get(300, TimeUnit.MILLISECONDS)).isInstanceOf(TimeoutException.class);
				return saving;
			});

			assertThat(answer.get()).isEqualTo(404);
			assertThat(stored(note.getId())).isNull();
		}
		finally {
			autosave.shutdownNow();
		}
	}

	@Test
	void namesOfFoldersAreNeverLogged(CapturedOutput output) throws Exception {
		Folder folder = newFolder(anna, "secret folder");
		create("secret name", folder.getId()).andExpect(status().isCreated());
		create("secret".repeat(100), null).andExpect(status().is(422));
		rename(folder, "secret change").andExpect(status().isOk());
		ask(anna, PATCH, FOLDERS + "/" + folder.getId(), "{\"name\":\"secret broken").andExpect(status().isBadRequest());
		list();
		delete(folder).andExpect(status().isNoContent());

		assertThat(output).doesNotContain("secret");
	}
}
