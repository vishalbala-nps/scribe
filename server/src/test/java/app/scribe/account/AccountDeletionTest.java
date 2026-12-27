package app.scribe.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scribe.ApiTest;
import app.scribe.folders.Folder;
import app.scribe.notes.Note;
import com.google.firebase.ErrorCode;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuthException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

class AccountDeletionTest extends ApiTest {

	@MockitoSpyBean
	private UserRepository users;

	private record Person(String id, String token) {
	}

	/** Signs a person in, and gives them three nested folders and four notes. */
	private Person personWithNotes(String name) throws Exception {
		Person person = new Person(name, token(name, Instant.now()));
		doNothing().when(firebase).deleteUser(name);
		me(person).andExpect(status().isOk());

		save(new Note(name, null, "No folder", "", NOW));
		UUID folder = null;
		for (String title : new String[] {"Travel", "2026", "Japan"}) {
			folder = save(new Folder(name, folder, title, NOW)).getId();
			save(new Note(name, folder, "In " + title, "text", NOW));
		}
		return person;
	}

	private ResultActions deleteAccount(Person person) throws Exception {
		return ask(person.token(), HttpMethod.DELETE, "/api/v1/account", null);
	}

	private ResultActions me(Person person) throws Exception {
		return ask(person.token(), HttpMethod.GET, "/api/v1/me", null);
	}

	private long count(String entity, String owner, Person person) {
		return entities.createQuery("select count(e) from " + entity + " e where e." + owner + " = :id", Long.class)
				.setParameter("id", person.id())
				.getSingleResult();
	}

	private void assertHasEverything(Person person) {
		assertThat(count("User", "id", person)).isEqualTo(1);
		assertThat(count("Folder", "ownerId", person)).isEqualTo(3);
		assertThat(count("Note", "ownerId", person)).isEqualTo(4);
	}

	private void assertHasNothing(Person person) {
		assertThat(count("User", "id", person)).isZero();
		assertThat(count("Folder", "ownerId", person)).isZero();
		assertThat(count("Note", "ownerId", person)).isZero();
	}

	private static FirebaseAuthException firebaseSays(AuthErrorCode reason) {
		return new FirebaseAuthException(ErrorCode.UNKNOWN, "secret", null, null, reason);
	}

	@Test
	void deletingRemovesEverythingOfThisPersonAndNothingElse() throws Exception {
		Person anna = personWithNotes("delete-anna");
		Person ben = personWithNotes("delete-ben");
		assertHasEverything(anna);

		deleteAccount(anna).andExpect(status().isNoContent()).andExpect(content().string(""));

		assertHasNothing(anna);
		verify(firebase).deleteUser("delete-anna");
		assertHasEverything(ben);
		verify(firebase, never()).deleteUser("delete-ben");
		me(ben).andExpect(status().isOk());
	}

	@Test
	void afterwardsNoTokenWorksAndTheUserDoesNotComeBack() throws Exception {
		Person carl = personWithNotes("delete-carl");
		deleteAccount(carl).andExpect(status().isNoContent());
		// The token itself is good for up to an hour, but Firebase no longer knows the person.
		doThrow(firebaseSays(AuthErrorCode.USER_NOT_FOUND)).when(firebase).verifyIdToken(carl.token(), true);

		for (String address : new String[] {"/me", "/notes", "/notes?q=in", "/folders", "/export"}) {
			ask(carl.token(), HttpMethod.GET, "/api/v1" + address, null)
					.andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("unauthorized"));
		}
		create(carl, "/api/v1/notes", "{}").andExpect(status().isUnauthorized());
		deleteAccount(carl).andExpect(status().isUnauthorized());
		assertHasNothing(carl);
	}

	@Test
	void whoeverIsAlreadyGoneAtFirebaseCanStillBeDeletedHere() throws Exception {
		Person dora = personWithNotes("delete-dora");
		doThrow(firebaseSays(AuthErrorCode.USER_NOT_FOUND)).when(firebase).deleteUser("delete-dora");

		deleteAccount(dora).andExpect(status().isNoContent());

		assertHasNothing(dora);
	}

	@Test
	void ifFirebaseFailsNothingIsDeleted(CapturedOutput output) throws Exception {
		Person emma = personWithNotes("delete-emma");
		doThrow(firebaseSays(null)).when(firebase).deleteUser("delete-emma");

		deleteAccount(emma).andExpect(status().isInternalServerError())
				.andExpect(jsonPath("$.code").value("internal_error"));

		assertHasEverything(emma);
		assertThat(output).doesNotContain("secret", emma.token());
	}

	@Test
	void ifTheDatabaseFailsAllRowsStayAndTryingAgainWorks() throws Exception {
		Person finn = personWithNotes("delete-finn");
		// The last of the steps fails, so the earlier ones must be undone.
		doThrow(new DataAccessResourceFailureException("secret")).when(users).delete(finn.id());

		deleteAccount(finn).andExpect(status().isInternalServerError());
		assertHasEverything(finn);

		reset(users); // It works again. Firebase has already deleted the person.
		doThrow(firebaseSays(AuthErrorCode.USER_NOT_FOUND)).when(firebase).verifyIdToken(finn.token(), true);
		doThrow(firebaseSays(AuthErrorCode.USER_NOT_FOUND)).when(firebase).deleteUser("delete-finn");
		deleteAccount(finn).andExpect(status().isNoContent());
		assertHasNothing(finn);
	}

	@Test
	void whatIsCreatedAtTheSameMomentIsDeletedToo() throws Exception {
		for (int round = 0; round < 50; round++) {
			Person ida = personWithNotes("delete-ida-" + round);
			// From this moment on, Firebase no longer knows the person.
			doAnswer(call -> {
				doThrow(firebaseSays(AuthErrorCode.USER_NOT_FOUND)).when(firebase).verifyIdToken(ida.token(), true);
				return null;
			}).when(firebase).deleteUser(ida.id());

			List<Integer> answers = ApiTest.together(() -> deleteAccount(ida),
					() -> create(ida, "/api/v1/notes", "{}"),
					() -> create(ida, "/api/v1/folders", "{\"name\":\"Late\"}"));

			assertThat(answers.get(0)).isEqualTo(204);
			assertThat(answers.subList(1, 3)).allMatch(status -> status == 201 || status == 401);
			assertHasNothing(ida);
		}
	}

	private ResultActions create(Person person, String address, String body) throws Exception {
		return ask(person.token(), HttpMethod.POST, address, body);
	}
}
