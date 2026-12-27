package app.scribe.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scribe.ApiTest;
import app.scribe.export.ExportTest;
import app.scribe.folders.Folder;
import app.scribe.notes.Note;
import com.google.firebase.ErrorCode;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.FirebaseToken;
import com.jayway.jsonpath.JsonPath;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
class AccountDeletionTest {

	private static final Instant NOW = Instant.parse("2026-06-15T12:00:00Z");

	@Autowired
	private MockMvc mvc;

	@Autowired
	private EntityManager entities;

	@Autowired
	private TransactionTemplate transaction;

	@MockitoSpyBean
	private UserRepository users;

	@MockitoSpyBean
	private FirebaseAuth firebase;

	private record Person(String id, String token) {
	}

	/** Signs a person in, and gives them three nested folders and four notes. */
	private Person personWithNotes(String name) throws Exception {
		FirebaseToken token = mock(FirebaseToken.class);
		when(token.getUid()).thenReturn(name);
		when(token.isEmailVerified()).thenReturn(true);
		doReturn(token).when(firebase).verifyIdToken("firebase-" + name, true);
		doNothing().when(firebase).deleteUser(name);
		String ours = JsonPath.read(exchange("firebase-" + name)
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.token");

		save(new Note(name, null, "No folder", "", NOW));
		UUID folder = null;
		for (String title : new String[] {"Travel", "2026", "Japan"}) {
			folder = save(new Folder(name, folder, title, NOW)).getId();
			save(new Note(name, folder, "In " + title, "text", NOW));
		}
		return new Person(name, ours);
	}

	private <T> T save(T entity) {
		transaction.executeWithoutResult(status -> entities.persist(entity));
		return entity;
	}

	private ResultActions exchange(String firebaseToken) throws Exception {
		return mvc.perform(post("/api/v1/auth/exchange").contentType(MediaType.APPLICATION_JSON)
				.content("{\"firebaseToken\":\"" + firebaseToken + "\"}"));
	}

	private ResultActions deleteAccount(Person person) throws Exception {
		return mvc.perform(delete("/api/v1/account").header("Authorization", "Bearer " + person.token()));
	}

	private ResultActions me(Person person) throws Exception {
		return mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + person.token()));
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
		doThrow(firebaseSays(AuthErrorCode.USER_NOT_FOUND)).when(firebase).verifyIdToken("firebase-delete-carl", true);

		me(carl).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("unauthorized"));
		exchange("firebase-delete-carl").andExpect(status().isUnauthorized());
		assertThat(users.existsById("delete-carl")).isFalse();
		// Our token stays valid for up to 30 days, but there is nothing left to see.
		for (String list : new String[] {"/notes", "/notes?q=in", "/folders"}) {
			mvc.perform(get("/api/v1" + list).header("Authorization", "Bearer " + carl.token()))
					.andExpect(status().isOk()).andExpect(jsonPath("$..id").isEmpty());
		}
		byte[] zip = mvc.perform(get("/api/v1/export").header("Authorization", "Bearer " + carl.token()))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
		assertThat(ExportTest.unzip(zip)).isEmpty();

		// Asking again when everything is gone is not an error.
		deleteAccount(carl).andExpect(status().isNoContent());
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

		reset(users); // It works again.
		doThrow(firebaseSays(AuthErrorCode.USER_NOT_FOUND)).when(firebase).deleteUser("delete-finn");
		deleteAccount(finn).andExpect(status().isNoContent());
		assertHasNothing(finn);
	}

	@Test
	void whatIsCreatedAtTheSameMomentIsDeletedToo() throws Exception {
		for (int round = 0; round < 50; round++) {
			Person ida = personWithNotes("delete-ida-" + round);

			List<Integer> answers = ApiTest.together(() -> deleteAccount(ida),
					() -> create(ida, "/api/v1/notes", "{}"),
					() -> create(ida, "/api/v1/folders", "{\"name\":\"Late\"}"));

			assertThat(answers.get(0)).isEqualTo(204);
			assertThat(answers.subList(1, 3)).allMatch(status -> status == 201 || status == 401);
			assertHasNothing(ida);
		}
	}

	private ResultActions create(Person person, String address, String body) throws Exception {
		return mvc.perform(post(address).header("Authorization", "Bearer " + person.token())
				.contentType(MediaType.APPLICATION_JSON).content(body));
	}

	@Test
	void withoutTheDatabaseMeIsAnErrorAndNotASignOut() throws Exception {
		Person gina = personWithNotes("delete-gina");
		doThrow(new DataAccessResourceFailureException("secret")).when(users).existsById(any());

		me(gina).andExpect(status().isInternalServerError()).andExpect(jsonPath("$.code").value("internal_error"));
	}
}
