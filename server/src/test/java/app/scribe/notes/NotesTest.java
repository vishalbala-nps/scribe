package app.scribe.notes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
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
import app.scribe.folders.Folder;
import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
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
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.http.MediaType;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.json.JsonMapper;

class NotesTest extends ApiTest {

	private static final String NOTES = "/api/v1/notes";

	private User anna;

	@BeforeEach
	void aNewPerson() {
		anna = newUser();
	}

	private static String json(Object value) {
		return JsonMapper.shared().writeValueAsString(value);
	}

	private UUID create(String body) throws Exception {
		String answer = ask(anna, POST, NOTES, body).andExpect(status().isCreated())
				.andReturn().getResponse().getContentAsString();
		return UUID.fromString(JsonPath.read(answer, "$.id"));
	}

	// Create and open

	@Test
	void aNewNoteComesBackInFullAndCanBeOpened() throws Exception {
		Folder work = newFolder(anna, "Work");
		Instant before = Instant.now().minusMillis(1);

		String created = ask(anna, POST, NOTES,
				"{\"title\":\"Zoë's café 🏕\",\"content\":\"# Hi\\n\\\"you\\\"\",\"folderId\":\"" + work.getId() + "\"}")
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.title").value("Zoë's café 🏕"))
				.andExpect(jsonPath("$.content").value("# Hi\n\"you\""))
				.andExpect(jsonPath("$.folderId").value(work.getId().toString()))
				.andExpect(jsonPath("$.pinned").value(false))
				.andExpect(jsonPath("$.version").value(0))
				.andExpect(jsonPath("$.length()").value(8))
				.andReturn().getResponse().getContentAsString();

		String createdAt = JsonPath.read(created, "$.createdAt");
		assertThat(Instant.parse(createdAt)).isBetween(before, Instant.now());
		assertThat(Instant.parse(createdAt).getNano() % 1_000_000).isZero();
		assertThat(JsonPath.<String>read(created, "$.updatedAt")).isEqualTo(createdAt);
		String id = JsonPath.read(created, "$.id");
		ask(anna, GET, NOTES + "/" + id, null).andExpect(status().isOk()).andExpect(content().json(created));
	}

	@Test
	void everyFieldOfANewNoteIsOptional() throws Exception {
		ask(anna, POST, NOTES, "{}")
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.title").value(""))
				.andExpect(jsonPath("$.content").value(""))
				.andExpect(jsonPath("$.folderId").isEmpty());
	}

	@Test
	void whatTheClientMayNotDecideIsIgnored() throws Exception {
		User ben = newUser();
		UUID wanted = UUID.randomUUID();

		UUID id = create("{\"id\":\"" + wanted + "\",\"userId\":\"" + ben.getId() + "\",\"owner\":{\"id\":\""
				+ ben.getId() + "\"},\"createdAt\":\"2000-01-01T00:00:00Z\",\"version\":7}");

		Note note = stored(id);
		assertThat(id).isNotEqualTo(wanted);
		assertThat(note.getOwnerId()).isEqualTo(anna.getId());
		assertThat(note.getCreatedAt()).isAfter(NOW);
		assertThat(note.getVersion()).isZero();
	}

	@Test
	void aDeletedUserCannotCreateANote() throws Exception {
		createWhileDeleted(anna, NOTES, "{\"title\":\"Late\"}")
				.andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.code").value("unauthorized"));
	}

	// Limits

	@Test
	void aTitleHasAtMost500Characters() throws Exception {
		UUID id = create(json(new Text("é".repeat(500), null)));

		String tooLong = json(new Text("é".repeat(501), null));
		ask(anna, POST, NOTES, tooLong)
				.andExpect(status().is(422)).andExpect(jsonPath("$.code").value("title_too_long"));
		change(id, 0, "é".repeat(501), null)
				.andExpect(status().is(422)).andExpect(jsonPath("$.code").value("title_too_long"));
		assertThat(stored(id).getTitle()).hasSize(500);
	}

	@ParameterizedTest
	@ValueSource(strings = {"x", "é", "\n"})
	void aTextHasAtMostAMillionBytes(String letter) throws Exception {
		int bytes = letter.getBytes(StandardCharsets.UTF_8).length;
		String longest = letter.repeat(1_000_000 / bytes);
		UUID id = create(json(new Text(null, longest)));

		String tooLong = json(new Text(null, longest + "x"));
		ask(anna, POST, NOTES, tooLong)
				.andExpect(status().is(422)).andExpect(jsonPath("$.code").value("content_too_long"));
		change(id, 0, null, longest + "x")
				.andExpect(status().is(422)).andExpect(jsonPath("$.code").value("content_too_long"));
		assertThat(stored(id).getContent()).isEqualTo(longest);
		assertThat(JsonPath.<String>read(list(""), "$.items[0].preview")).isEqualTo(longest.substring(0, 200));
	}

	@Test
	void aHugeRequestIsRefused() throws Exception {
		ask(anna, POST, NOTES, json(new Text(null, "x".repeat(3_500_000))))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("bad_request"));
	}

	private record Text(String title, String content) {
	}

	private record Change(String title, String content, long version) {
	}

	/** What a person types who last saw this version. Leaves out what is null. */
	private ResultActions change(UUID id, long version, String title, String content) throws Exception {
		return ask(anna, PATCH, NOTES + "/" + id, json(new Change(title, content, version)));
	}

	// Change

	@Test
	void onlyWhatIsSentChanges() throws Exception {
		Note note = newNote(anna, null, "Old", NOW);

		change(note.getId(), 0, "New", null)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.title").value("New"))
				.andExpect(jsonPath("$.preview").value("Text of Old"))
				.andExpect(jsonPath("$.content").doesNotExist())
				.andExpect(jsonPath("$.version").value(1))
				.andExpect(jsonPath("$.length()").value(8));
		change(note.getId(), 1, null, "")
				.andExpect(jsonPath("$.title").value("New"))
				.andExpect(jsonPath("$.version").value(2))
				.andExpect(jsonPath("$.preview").value(""));

		Note stored = stored(note.getId());
		assertThat(stored.getTitle()).isEqualTo("New");
		assertThat(stored.getContent()).isEmpty();
		assertThat(stored.getUpdatedAt()).isAfter(NOW);
		assertThat(stored.getCreatedAt()).isEqualTo(NOW);
	}

	@ParameterizedTest
	@ValueSource(strings = {"{}", "{\"pinned\":true}", "{\"title\":\"Same\",\"content\":\"Text of Same\",\"version\":0}"})
	void withoutNewTextTheTimeStays(String body) throws Exception {
		Note note = newNote(anna, null, "Same", NOW);

		ask(anna, PATCH, NOTES + "/" + note.getId(), body)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.updatedAt").value(NOW.toString()))
				.andExpect(jsonPath("$.version").value(0))
				.andExpect(jsonPath("$.pinned").value(body.contains("pinned")));

		assertThat(stored(note.getId()).getUpdatedAt()).isEqualTo(NOW);
		assertThat(stored(note.getId()).getVersion()).isZero();
	}

	@Test
	void aStarCanBeRemovedAgain() throws Exception {
		Note note = newNote(anna, null, "Star", NOW);
		ask(anna, PATCH, NOTES + "/" + note.getId(), "{\"pinned\":true}").andExpect(status().isOk());
		assertThat(stored(note.getId()).isPinned()).isTrue();

		ask(anna, PATCH, NOTES + "/" + note.getId(), "{\"pinned\":false}").andExpect(jsonPath("$.pinned").value(false));
		assertThat(stored(note.getId()).isPinned()).isFalse();
	}

	@Test
	void aStarOrAMoveNeverGetsInTheWayOfAText() throws Exception {
		Folder work = newFolder(anna, "Work");
		for (int round = 0; round < 30; round++) {
			Note note = newNote(anna, null, "Race", NOW);
			String address = NOTES + "/" + note.getId();

			assertThat(together(() -> ask(anna, PATCH, address, "{\"pinned\":true}"),
					() -> ask(anna, PUT, address + "/folder", "{\"folderId\":\"" + work.getId() + "\"}"),
					() -> change(note.getId(), 0, null, "typed"))).containsExactly(200, 200, 200);

			Note stored = stored(note.getId());
			assertThat(stored.isPinned()).isTrue();
			assertThat(stored.getFolderId()).isEqualTo(work.getId());
			assertThat(stored.getContent()).isEqualTo("typed");
			assertThat(stored.getVersion()).isEqualTo(1);
		}
	}

	/** The text was loaded before the star came. Saving it must not bring back the old star. */
	@Test
	void aStarThatComesDuringASaveIsKept() throws Exception {
		Note note = newNote(anna, null, "Race", NOW);
		var autosave = Executors.newSingleThreadExecutor();
		try {
			// The star is set, but its transaction is still open, so the save has to wait.
			Future<Integer> answer = transaction.execute(status -> {
				entities.createQuery("update Note n set n.pinned = true where n.id = :id")
						.setParameter("id", note.getId()).executeUpdate();
				Future<Integer> saving = autosave.submit(
						() -> change(note.getId(), 0, null, "typed").andReturn().getResponse().getStatus());
				assertThatThrownBy(() -> saving.get(300, TimeUnit.MILLISECONDS)).isInstanceOf(TimeoutException.class);
				return saving;
			});

			assertThat(answer.get()).isEqualTo(200);
			assertThat(stored(note.getId()).isPinned()).isTrue();
			assertThat(stored(note.getId()).getContent()).isEqualTo("typed");
		}
		finally {
			autosave.shutdownNow();
		}
	}

	// Versions

	@Test
	void aTextThatIsBasedOnAnOldVersionIsRefused() throws Exception {
		UUID id = create("{\"title\":\"List\",\"content\":\"Milk\"}");
		change(id, 0, null, "Milk, Bread").andExpect(status().isOk()).andExpect(jsonPath("$.version").value(1));
		ask(anna, PATCH, NOTES + "/" + id, "{\"pinned\":true}").andExpect(status().isOk());
		String current = ask(anna, GET, NOTES + "/" + id, null).andReturn().getResponse().getContentAsString();

		for (String body : List.of("{\"content\":\"Milk, Eggs\",\"version\":0}", "{\"title\":\"Mine\",\"version\":0}",
				"{\"title\":\"Mine\",\"pinned\":false,\"version\":0}", "{\"title\":\"Mine\",\"version\":2}")) {
			String answer = ask(anna, PATCH, NOTES + "/" + id, body)
					.andExpect(status().isConflict())
					.andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
					.andExpect(jsonPath("$.code").value("version_conflict"))
					.andReturn().getResponse().getContentAsString();
			assertThat(json(JsonPath.read(answer, "$.note"))).isEqualTo(json(JsonPath.read(current, "$")));
		}

		ask(anna, GET, NOTES + "/" + id, null).andExpect(content().json(current, JsonCompareMode.STRICT));
	}

	@ParameterizedTest
	@ValueSource(strings = {"{\"title\":\"New\"}", "{\"content\":\"\"}", "{\"content\":\"New\",\"pinned\":true}",
			"{\"content\":\"New\",\"version\":null}"})
	void aTextWithoutAVersionIsRefused(String body) throws Exception {
		Note note = newNote(anna, null, "Old", NOW);

		ask(anna, PATCH, NOTES + "/" + note.getId(), body)
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("bad_request"));

		assertThat(stored(note.getId())).usingRecursiveComparison().ignoringFields("owner", "folder").isEqualTo(note);
	}

	/** They change no text, so the next save must not look like a conflict. */
	@Test
	void aStarOrAMoveKeepsTheVersion() throws Exception {
		Folder work = newFolder(anna, "Work");
		Note note = newNote(anna, null, "Old", NOW);
		String address = NOTES + "/" + note.getId();

		ask(anna, PATCH, address, "{\"pinned\":true}")
				.andExpect(status().isOk()).andExpect(jsonPath("$.version").value(0));
		ask(anna, PUT, address + "/folder", "{\"folderId\":\"" + work.getId() + "\"}")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.version").value(0))
				.andExpect(jsonPath("$.pinned").value(true))
				.andExpect(jsonPath("$.title").value("Old"))
				.andExpect(jsonPath("$.preview").value("Text of Old"));

		Note stored = stored(note.getId());
		assertThat(stored.getVersion()).isZero();
		assertThat(stored.getContent()).isEqualTo("Text of Old");
		assertThat(stored.getUpdatedAt()).isEqualTo(NOW);
	}

	@Test
	void theVersionOfEveryAnswerWorksForTheNextSave() throws Exception {
		String answer = ask(anna, POST, NOTES, "{}").andReturn().getResponse().getContentAsString();
		UUID id = UUID.fromString(JsonPath.read(answer, "$.id"));
		String address = NOTES + "/" + id;

		answer = change(id, version(answer), "1", null).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		answer = change(id, version(answer), "2", "2").andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		answer = ask(anna, PATCH, address, "{\"title\":\"3\",\"pinned\":true,\"version\":" + version(answer) + "}")
				.andExpect(status().isOk()).andExpect(jsonPath("$.pinned").value(true))
				.andReturn().getResponse().getContentAsString();
		answer = change(id, version(answer), "4", null).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		assertThat(JsonPath.<Integer>read(list(""), "$.items[0].version")).isEqualTo(version(answer));
		answer = ask(anna, GET, address, null).andReturn().getResponse().getContentAsString();
		change(id, version(answer), "5", null).andExpect(status().isOk());

		assertThat(stored(id).getTitle()).isEqualTo("5");
		assertThat(stored(id).getContent()).isEqualTo("2");
	}

	private static int version(String answer) {
		return JsonPath.read(answer, "$.version");
	}

	@Test
	void ofTwoTextsAtTheSameMomentOnlyOneIsSaved() throws Exception {
		for (int round = 0; round < 30; round++) {
			Note note = newNote(anna, null, "Race", NOW);

			List<Integer> answers = together(() -> change(note.getId(), 0, null, "first"),
					() -> change(note.getId(), 0, null, "second"));

			assertThat(answers).containsExactlyInAnyOrder(200, 409);
			assertThat(stored(note.getId()).getContent()).isEqualTo(answers.get(0) == 200 ? "first" : "second");
			assertThat(stored(note.getId()).getVersion()).isEqualTo(1);
		}
	}

	// Move and delete

	@Test
	void aNoteMovesIntoAFolderAndOutAgain() throws Exception {
		Folder work = newFolder(anna, "Work");
		Folder home = newFolder(anna, "Home");
		Note note = newNote(anna, work.getId(), "Moving", NOW);
		String address = NOTES + "/" + note.getId() + "/folder";

		ask(anna, PUT, address, "{\"folderId\":\"" + home.getId() + "\"}")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.folderId").value(home.getId().toString()))
				.andExpect(jsonPath("$.updatedAt").value(NOW.toString()));
		assertThat(stored(note.getId()).getFolderId()).isEqualTo(home.getId());

		ask(anna, PUT, address, "{\"folderId\":null}")
				.andExpect(status().isOk()).andExpect(jsonPath("$.folderId").isEmpty());
		assertThat(stored(note.getId()).getFolderId()).isNull();
	}

	/** Null is "in no folder". A field that is missing is a mistake. */
	@ParameterizedTest
	@ValueSource(strings = {"{}", "{\"folder\":null}", "{\"parentId\":null}"})
	void aMoveSaysWhereTo(String body) throws Exception {
		Folder work = newFolder(anna, "Work");
		Note note = newNote(anna, work.getId(), "Stays", NOW);

		ask(anna, PUT, NOTES + "/" + note.getId() + "/folder", body)
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("bad_request"));

		assertThat(stored(note.getId()).getFolderId()).isEqualTo(work.getId());
	}

	@Test
	void aDeletedNoteIsGone() throws Exception {
		Note note = newNote(anna, null, "Bye", NOW);
		Note other = newNote(anna, null, "Stays", NOW);

		ask(anna, DELETE, NOTES + "/" + note.getId(), null)
				.andExpect(status().isNoContent()).andExpect(content().string(""));

		assertThat(stored(note.getId())).isNull();
		assertThat(stored(other.getId())).isNotNull();
		ask(anna, GET, NOTES + "/" + note.getId(), null).andExpect(status().isNotFound());
		ask(anna, DELETE, NOTES + "/" + note.getId(), null).andExpect(status().isNotFound());
	}

	// List

	private String list(String parameters) throws Exception {
		return ask(anna, GET, NOTES + parameters, null).andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
	}

	private static List<String> titles(String answer) {
		return JsonPath.read(answer, "$.items[*].title");
	}

	@Test
	void theNewestEditComesFirst() throws Exception {
		newNote(anna, null, "Old", NOW);
		newNote(anna, null, "Newest", NOW.plusSeconds(2));
		newNote(anna, null, "Middle", NOW.plusSeconds(1));

		String answer = list("");

		assertThat(titles(answer)).containsExactly("Newest", "Middle", "Old");
		assertThat(JsonPath.<Boolean>read(answer, "$.hasMore")).isFalse();
		assertThat(JsonPath.<java.util.Map<String, Object>>read(answer, "$.items[0]")).containsOnlyKeys(
				"id", "title", "preview", "folderId", "pinned", "version", "createdAt", "updatedAt");
	}

	@Test
	void anEmptyListIsNotAnError() throws Exception {
		assertThat(list("")).isEqualTo("{\"items\":[],\"hasMore\":false}");
	}

	@Test
	void pagesShowEveryNoteOnceEvenWithEqualTimes() throws Exception {
		List<String> all = new ArrayList<>();
		for (int i = 0; i < 6; i++) {
			all.add(newNote(anna, null, "Note " + i, NOW).getTitle());
		}

		List<String> seen = new ArrayList<>();
		for (int page = 0; page < 3; page++) {
			String answer = list("?limit=2&page=" + page);
			assertThat(titles(answer)).hasSize(2);
			// The last page is exactly full, and still the last one.
			assertThat(JsonPath.<Boolean>read(answer, "$.hasMore")).isEqualTo(page < 2);
			seen.addAll(titles(answer));
		}

		assertThat(seen).containsExactlyInAnyOrderElementsOf(all);
		assertThat(titles(list("?limit=2&page=3"))).isEmpty();
	}

	@Test
	void aPageHas50NotesUnlessAskedOtherwise() throws Exception {
		for (int i = 0; i < 101; i++) {
			newNote(anna, null, "Note " + i, NOW);
		}

		assertThat(titles(list(""))).hasSize(50);
		assertThat(titles(list("?limit=100"))).hasSize(100);
	}

	@ParameterizedTest
	@ValueSource(strings = {"page=-1", "page=x", "page=2147483647", "page=99999999999", "limit=0", "limit=-1",
			"limit=101", "limit=x", "folderId=x", "folderId=", "folderId=ROOT", "pinned=x"})
	void anUnusableParameterIsABadRequest(String parameter) throws Exception {
		ask(anna, GET, NOTES + "?" + parameter, null)
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("bad_request"));
	}

	@Test
	void theListCanBeFilteredByFolderAndStar() throws Exception {
		Folder work = newFolder(anna, "Work");
		newNote(anna, null, "Loose", NOW);
		newNote(anna, work.getId(), "Work", NOW);
		for (Note note : List.of(newNote(anna, null, "Loose star", NOW), newNote(anna, work.getId(), "Work star", NOW))) {
			ask(anna, PATCH, NOTES + "/" + note.getId(), "{\"pinned\":true}").andExpect(status().isOk());
		}

		assertThat(titles(list(""))).hasSize(4);
		assertThat(titles(list("?folderId=" + work.getId()))).containsExactlyInAnyOrder("Work", "Work star");
		assertThat(titles(list("?pinned=true"))).containsExactlyInAnyOrder("Loose star", "Work star");
		assertThat(titles(list("?pinned=false"))).containsExactlyInAnyOrder("Loose", "Work");
		assertThat(titles(list("?pinned=true&folderId=" + work.getId()))).containsExactly("Work star");
	}

	@Test
	void theWordRootListsTheNotesInNoFolder() throws Exception {
		Folder work = newFolder(anna, "Work");
		newNote(anna, null, "Milk 1", NOW);
		newNote(anna, work.getId(), "Milk 2", NOW.plusSeconds(1));
		newNote(anna, null, "Eggs", NOW.plusSeconds(2));
		Note star = newNote(anna, null, "Milk 3", NOW.plusSeconds(3));
		ask(anna, PATCH, NOTES + "/" + star.getId(), "{\"pinned\":true}").andExpect(status().isOk());

		assertThat(titles(list("?folderId=root"))).containsExactly("Milk 3", "Eggs", "Milk 1");
		assertThat(titles(list("?folderId=root&pinned=true"))).containsExactly("Milk 3");
		assertThat(titles(list("?folderId=root&pinned=false"))).containsExactly("Eggs", "Milk 1");
		assertThat(titles(list("?folderId=root&q=milk"))).containsExactly("Milk 3", "Milk 1");
		String first = list("?folderId=root&limit=2");
		assertThat(titles(first)).containsExactly("Milk 3", "Eggs");
		assertThat(JsonPath.<Boolean>read(first, "$.hasMore")).isTrue();
		String second = list("?folderId=root&limit=2&page=1");
		assertThat(titles(second)).containsExactly("Milk 1");
		assertThat(JsonPath.<Boolean>read(second, "$.hasMore")).isFalse();
	}

	/** Elsewhere, "no folder" is null. */
	@Test
	void onlyTheListKnowsTheWordRoot() throws Exception {
		Folder work = newFolder(anna, "Work");
		Note note = newNote(anna, work.getId(), "Stays", NOW);

		ask(anna, POST, NOTES, "{\"folderId\":\"root\"}").andExpect(status().isBadRequest());
		ask(anna, PUT, NOTES + "/" + note.getId() + "/folder", "{\"folderId\":\"root\"}")
				.andExpect(status().isBadRequest());

		assertThat(titles(list(""))).containsExactly("Stays");
		assertThat(stored(note.getId()).getFolderId()).isEqualTo(work.getId());
	}

	private List<String> search(String text) throws Exception {
		return titles(list("?q=" + text));
	}

	private Note newNote(String title, String content) {
		return save(new Note(anna.getId(), null, title, content, NOW));
	}

	@Test
	void aSearchLooksInTitlesAndTextsAndIgnoresCase() throws Exception {
		newNote("Buy Milk", "today");
		newNote("Shopping", "eggs,\nMILK and bread");
		newNote("Travel", "GRÖSSE 🏕");
		newNote(null, null);

		assertThat(search("milk")).containsExactlyInAnyOrder("Buy Milk", "Shopping");
		assertThat(search("  mILk ")).containsExactlyInAnyOrder("Buy Milk", "Shopping");
		assertThat(search("milk and")).containsExactly("Shopping");
		assertThat(search("and milk")).isEmpty();
		assertThat(search("größe")).isEmpty();
		assertThat(search("grösse 🏕")).containsExactly("Travel");
	}

	/** In a query, some of these characters stand for "anything". */
	@ParameterizedTest
	@ValueSource(strings = {"100%", "a_b", "wow!", "c:\\d", "it's", "!%"})
	void aSearchTakesEveryCharacterLiterally(String text) throws Exception {
		newNote("In the title: " + text, "");
		newNote("In the text", "x" + text + "x");
		newNote("1000 axb wow c:d its", "100 a-b c:/d ! %");

		assertThat(search(text)).containsExactlyInAnyOrder("In the title: " + text, "In the text");
	}

	/** The character with the number 0 is invisible, and PostgreSQL cannot store it. */
	@Test
	void theCharacterZeroIsLeftOut() throws Exception {
		String created = ask(anna, POST, NOTES, "{\"title\":\"Mi\\u0000lk\",\"content\":\"\\u0000Buy\\u0000 it\"}")
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.title").value("Milk"))
				.andExpect(jsonPath("$.content").value("Buy it"))
				.andReturn().getResponse().getContentAsString();
		UUID id = UUID.fromString(JsonPath.read(created, "$.id"));

		ask(anna, PATCH, NOTES + "/" + id, "{\"title\":\"Te\\u0000a\",\"content\":\"Drink\\u0000 it\",\"version\":0}")
				.andExpect(status().isOk()).andExpect(jsonPath("$.title").value("Tea"));

		assertThat(stored(id).getTitle()).isEqualTo("Tea");
		assertThat(stored(id).getContent()).isEqualTo("Drink it");
		assertThat(search("t\u0000ea")).containsExactly("Tea");
		assertThat(search("\u0000")).containsExactly("Tea");
	}

	/** Half an emoji is no valid text. A program can send it, but no keyboard can. */
	@Test
	void halfAnEmojiIsNoError() throws Exception {
		ask(anna, POST, NOTES, "{\"title\":\"a\\ud83c\",\"content\":\"\\udfd5b\"}").andExpect(status().isCreated());

		assertThat(search("a")).hasSize(1);
		assertThat(search("\ud83c")).isNotNull();
	}

	@Test
	void aSearchFindsWordsAtTheEndOfTheLongestText() throws Exception {
		newNote("Long", "x".repeat(999_990) + " needle");

		assertThat(search("needle")).containsExactly("Long");
	}

	@Test
	void aSearchWorksTogetherWithTheOtherFilters() throws Exception {
		Folder work = newFolder(anna, "Work");
		newNote(anna, null, "Milk 1", NOW);
		newNote(anna, work.getId(), "Milk 2", NOW.plusSeconds(1));
		newNote(anna, work.getId(), "Eggs", NOW.plusSeconds(2));
		Note star = newNote(anna, work.getId(), "Milk 3", NOW.plusSeconds(3));
		ask(anna, PATCH, NOTES + "/" + star.getId(), "{\"pinned\":true}").andExpect(status().isOk());

		assertThat(titles(list("?q=milk"))).containsExactly("Milk 3", "Milk 2", "Milk 1");
		assertThat(titles(list("?q=milk&folderId=" + work.getId()))).containsExactly("Milk 3", "Milk 2");
		assertThat(titles(list("?q=milk&pinned=false"))).containsExactly("Milk 2", "Milk 1");
		String first = list("?q=milk&limit=2");
		assertThat(titles(first)).containsExactly("Milk 3", "Milk 2");
		assertThat(JsonPath.<Boolean>read(first, "$.hasMore")).isTrue();
		String second = list("?q=milk&limit=2&page=1");
		assertThat(titles(second)).containsExactly("Milk 1");
		assertThat(JsonPath.<Boolean>read(second, "$.hasMore")).isFalse();
	}

	@Test
	void anEmptySearchGivesTheNormalList() throws Exception {
		newNote("One", "");
		newNote("Two", "");

		assertThat(search("")).hasSize(2);
		assertThat(search("   ")).hasSize(2);
	}

	@Test
	void aSearchHasAtMost200Characters() throws Exception {
		newNote("Long", "x".repeat(200));

		assertThat(search("x".repeat(200))).containsExactly("Long");
		ask(anna, GET, NOTES + "?q=" + "x".repeat(201), null)
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("bad_request"));
	}

	@Test
	void aPreviewIsTheFirst200Characters() throws Exception {
		save(new Note(anna.getId(), null, "Long", "x".repeat(300), NOW));
		save(new Note(anna.getId(), null, null, null, NOW.minusSeconds(1)));

		String answer = list("");

		assertThat(JsonPath.<String>read(answer, "$.items[0].preview")).isEqualTo("x".repeat(200));
		assertThat(JsonPath.<String>read(answer, "$.items[1].preview")).isEmpty();
		assertThat(JsonPath.<String>read(answer, "$.items[1].title")).isEmpty();
	}

	/** In Java an emoji counts as two characters, and half of one is not valid text. */
	@Test
	void aPreviewNeverEndsWithHalfAnEmoji() throws Exception {
		String text = "x".repeat(199) + "🏕 and more";
		Note note = save(new Note(anna.getId(), null, "Emoji", text, NOW));

		assertThat(JsonPath.<String>read(list(""), "$.items[0].preview")).isEqualTo("x".repeat(199));
		ask(anna, PATCH, NOTES + "/" + note.getId(), "{\"pinned\":true}")
				.andExpect(status().isOk()).andExpect(jsonPath("$.preview").value("x".repeat(199)));
	}

	@Test
	void theTextOfNotesIsNeverLogged(CapturedOutput output) throws Exception {
		UUID id = create("{\"title\":\"secret title\",\"content\":\"secret text\"}");
		ask(anna, PATCH, NOTES + "/" + id, "{\"content\":\"secret change\",\"version\":0}").andExpect(status().isOk());
		change(id, 0, null, "secret conflict").andExpect(status().isConflict());
		ask(anna, PATCH, NOTES + "/" + id, "{\"content\":\"secret broken");
		change(id, 1, "secret".repeat(100), null).andExpect(status().is(422));
		list("");
		list("?q=secret");
		ask(anna, GET, NOTES + "?q=" + "secret".repeat(50), null).andExpect(status().isBadRequest());

		assertThat(output).doesNotContain("secret");
	}

	@Test
	void aRequestWithoutJsonIsRefused() throws Exception {
		ask(anna, POST, NOTES, null).andExpect(status().is4xxClientError());
		mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(NOTES)
				.contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
	}
}
