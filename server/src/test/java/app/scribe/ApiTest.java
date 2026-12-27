package app.scribe;

import app.scribe.account.User;
import app.scribe.folders.Folder;
import app.scribe.notes.Note;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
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

	@Autowired
	private JwtEncoder tokens;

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
		var claims = JwtClaimsSet.builder().subject(person.getId()).issuer("scribe")
				.issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(600)).build();
		return tokens.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
				.getTokenValue();
	}

	/** Sends a request as this person. Without a body if it is null. */
	protected ResultActions ask(User person, HttpMethod method, String address, String body) throws Exception {
		var request = MockMvcRequestBuilders.request(method, address)
				.header("Authorization", "Bearer " + tokenOf(person));
		if (body != null) {
			request.contentType(MediaType.APPLICATION_JSON).content(body);
		}
		return mvc.perform(request);
	}
}
