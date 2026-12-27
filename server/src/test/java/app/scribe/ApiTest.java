package app.scribe;

import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;

import app.scribe.account.User;
import app.scribe.folders.Folder;
import app.scribe.notes.Note;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseToken;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.transaction.support.TransactionTemplate;

/** For tests that send requests as different people. */
@SpringBootTest
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
public abstract class ApiTest {

	protected static final Instant NOW = Instant.parse("2026-06-15T12:00:00Z");

	@Autowired
	protected MockMvc mvc;

	@Autowired
	protected EntityManager entities;

	@Autowired
	protected TransactionTemplate transaction;

	/** The real library, except for the tokens that a test makes up. */
	@MockitoSpyBean
	protected FirebaseAuth firebase;

	private final Map<String, FirebaseToken> tokens = new ConcurrentHashMap<>();

	/** Only Google can sign a good token, so the library is told which ones to accept. */
	@BeforeEach
	void acceptTheTokensOfTheTests() throws Exception {
		doAnswer(call -> {
			FirebaseToken token = tokens.get(call.<String>getArgument(0));
			return token != null ? token : call.callRealMethod();
		}).when(firebase).verifyIdToken(anyString(), anyBoolean());
	}

	protected <T> T save(T entity) {
		transaction.executeWithoutResult(status -> entities.persist(entity));
		return entity;
	}

	protected User newUser() {
		return save(new User(UUID.randomUUID().toString(), NOW));
	}

	protected Folder newFolder(User owner, String name) {
		return newFolder(owner, null, name);
	}

	protected Folder newFolder(User owner, UUID parentId, String name) {
		return save(new Folder(owner.getId(), parentId, name, NOW));
	}

	protected Note newNote(User owner, UUID folderId, String title, Instant time) {
		return save(new Note(owner.getId(), folderId, title, "Text of " + title, time));
	}

	/** The note as it is in the database, or null. */
	protected Note stored(UUID id) {
		return transaction.execute(status -> entities.find(Note.class, id));
	}

	/** Sends requests at the same moment. Gives the status of each answer, in the same order. */
	@SafeVarargs
	public static List<Integer> together(Callable<ResultActions>... requests) throws Exception {
		var threads = Executors.newFixedThreadPool(requests.length);
		try {
			var start = new CyclicBarrier(requests.length);
			List<Callable<Integer>> waiting = new ArrayList<>();
			for (var request : requests) {
				waiting.add(() -> {
					start.await();
					return request.call().andReturn().getResponse().getStatus();
				});
			}
			List<Integer> statuses = new ArrayList<>();
			for (var answer : threads.invokeAll(waiting)) {
				statuses.add(answer.get());
			}
			return statuses;
		}
		finally {
			threads.shutdownNow();
		}
	}

	protected String tokenOf(User person) {
		return token(person.getId(), Instant.now());
	}

	/** The token of somebody who signed in at this time. */
	protected String token(String personId, Instant signedInAt) {
		return token(personId, Map.of("email_verified", true, "auth_time", signedInAt.getEpochSecond()));
	}

	protected String token(String personId, Map<String, Object> content) {
		var claims = new HashMap<String, Object>(content);
		claims.put("sub", personId);
		String text = "token-" + UUID.randomUUID();
		try {
			// The library offers no other way to create one.
			var constructor = FirebaseToken.class.getDeclaredConstructor(Map.class);
			constructor.setAccessible(true);
			tokens.put(text, constructor.newInstance(claims));
		}
		catch (ReflectiveOperationException error) {
			throw new IllegalStateException(error);
		}
		return text;
	}

	/** Creates something for a person whose account is deleted just after the sign-in was checked. */
	protected ResultActions createWhileDeleted(User person, String address, String body) throws Exception {
		transaction.executeWithoutResult(status -> entities.remove(entities.find(User.class, person.getId())));
		return mvc.perform(MockMvcRequestBuilders.post(address)
				.with(authentication(new UsernamePasswordAuthenticationToken(person.getId(), null, List.of())))
				.contentType(MediaType.APPLICATION_JSON).content(body));
	}

	/** Sends a request as this person. Without a body if it is null. */
	protected ResultActions ask(User person, HttpMethod method, String address, String body) throws Exception {
		return ask(tokenOf(person), method, address, body);
	}

	protected ResultActions ask(String token, HttpMethod method, String address, String body) throws Exception {
		var request = MockMvcRequestBuilders.request(method, address).header("Authorization", "Bearer " + token);
		if (body != null) {
			request.contentType(MediaType.APPLICATION_JSON).content(body);
		}
		return mvc.perform(request);
	}
}
