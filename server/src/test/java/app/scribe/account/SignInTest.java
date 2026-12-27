package app.scribe.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.google.firebase.ErrorCode;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.FirebaseToken;
import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** Exchanging a Firebase token for one of ours. */
@SpringBootTest
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
class SignInTest {

	@Autowired
	private MockMvc mvc;

	@Autowired
	private UserRepository users;

	@Autowired
	private JwtDecoder ourTokens;

	/** The real library, except for the tokens that a test makes up. */
	@MockitoSpyBean
	private FirebaseAuth firebase;

	/** Only Google can sign a good token, so Firebase's answer is made up here. */
	private String firebaseToken(String person, boolean emailVerified) throws Exception {
		FirebaseToken token = mock(FirebaseToken.class);
		when(token.getUid()).thenReturn(person);
		when(token.isEmailVerified()).thenReturn(emailVerified);
		doReturn(token).when(firebase).verifyIdToken("firebase-token-of-" + person, true);
		return "firebase-token-of-" + person;
	}

	private ResultActions exchange(String firebaseToken) throws Exception {
		return mvc.perform(post("/api/v1/auth/exchange")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"firebaseToken\":\"" + firebaseToken + "\"}"));
	}

	private String signIn(String person) throws Exception {
		String answer = exchange(firebaseToken(person, true))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString();
		return JsonPath.read(answer, "$.token");
	}

	private String whoAmI(String token) throws Exception {
		String answer = mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString();
		return JsonPath.read(answer, "$.id");
	}

	@Test
	void theFirstExchangeCreatesTheUserAndLaterOnesUseIt() throws Exception {
		assertThat(users.existsById("anna")).isFalse();

		assertThat(whoAmI(signIn("anna"))).isEqualTo("anna");
		assertThat(users.existsById("anna")).isTrue();
		assertThat(whoAmI(signIn("anna"))).isEqualTo("anna");
	}

	@Test
	void twoPeopleAreTwoUsers() throws Exception {
		assertThat(whoAmI(signIn("ben"))).isEqualTo("ben");
		assertThat(whoAmI(signIn("carl"))).isEqualTo("carl");
	}

	@Test
	void ourTokenIsValidForThirtyDaysAndHoldsOnlyTheId() throws Exception {
		Instant before = Instant.now().minusSeconds(1);
		String answer = exchange(firebaseToken("dora", true))
				.andExpect(jsonPath("$.expiresInSeconds").value(2_592_000))
				.andExpect(header().doesNotExist("Set-Cookie"))
				.andExpect(header().string("Cache-Control", containsString("no-store")))
				.andReturn().getResponse().getContentAsString();

		Jwt token = ourTokens.decode(JsonPath.read(answer, "$.token"));
		assertThat(Duration.between(token.getIssuedAt(), token.getExpiresAt())).isEqualTo(Duration.ofDays(30));
		assertThat(token.getIssuedAt()).isBetween(before, Instant.now());
		assertThat(token.getClaims()).containsOnlyKeys("sub", "iss", "iat", "exp");
		assertThat(token.getSubject()).isEqualTo("dora");
	}

	@Test
	void firstExchangesAtTheSameMomentCreateOneUser() throws Exception {
		int requests = 4;
		var threads = Executors.newFixedThreadPool(requests);
		try {
			for (int round = 0; round < 20; round++) {
				String firebaseToken = firebaseToken("race-" + round, true);
				var start = new CyclicBarrier(requests);
				Callable<String> signInTogether = () -> {
					start.await();
					String answer = exchange(firebaseToken).andExpect(status().isOk())
							.andReturn().getResponse().getContentAsString();
					return whoAmI(JsonPath.read(answer, "$.token"));
				};
				Set<String> ids = new HashSet<>();
				for (Future<String> id : threads.invokeAll(Collections.nCopies(requests, signInTogether))) {
					ids.add(id.get());
				}
				assertThat(ids).hasSize(1);
			}
		}
		finally {
			threads.shutdownNow();
		}
	}

	@Test
	void anUnverifiedEmailIsForbiddenAndCreatesNoUser() throws Exception {
		exchange(firebaseToken("unverified", false))
				.andExpect(status().isForbidden())
				.andExpect(jsonPath("$.status").value(403))
				.andExpect(jsonPath("$.code").value("email_not_verified"));

		assertThat(users.existsById("unverified")).isFalse();
	}

	/** These go to the real Firebase library, which refuses them. */
	@ParameterizedTest
	@ValueSource(strings = {"nonsense", "expired", "other-project", "not-signed", "one-of-ours"})
	void aBadFirebaseTokenIsRefusedAndNotLogged(String kind, CapturedOutput output) throws Exception {
		String token = switch (kind) {
			case "nonsense" -> "nonsense-token";
			case "one-of-ours" -> signIn("emma");
			default -> unsignedFirebaseToken(kind);
		};

		exchange(token)
				.andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.code").value("unauthorized"));

		assertThat(users.existsById("bad")).isFalse();
		assertThat(output).doesNotContain(token);
	}

	/** The token itself is still good, but Firebase no longer wants this person. */
	@ParameterizedTest
	@EnumSource(names = {"USER_NOT_FOUND", "USER_DISABLED", "REVOKED_ID_TOKEN"})
	void whoeverFirebaseNoLongerAcceptsIsRefused(AuthErrorCode reason) throws Exception {
		doThrow(new FirebaseAuthException(ErrorCode.NOT_FOUND, "secret", null, null, reason))
				.when(firebase).verifyIdToken("gone", true);

		exchange("gone")
				.andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.code").value("unauthorized"));
	}

	private static String unsignedFirebaseToken(String kind) {
		String project = kind.equals("other-project") ? "other-project" : "scribe-test";
		long now = Instant.now().getEpochSecond();
		long expires = kind.equals("expired") ? now - 3600 : now + 3600;
		String algorithm = kind.equals("not-signed") ? "none" : "RS256";
		return encode("""
				{"alg":"%s","kid":"test"}""".formatted(algorithm)) + "." + encode("""
				{"iss":"https://securetoken.google.com/%s","aud":"%s","sub":"bad","iat":%d,"exp":%d}"""
				.formatted(project, project, now - 7200, expires)) + "." + encode("signature");
	}

	private static String encode(String text) {
		return Base64.getUrlEncoder().withoutPadding().encodeToString(text.getBytes(StandardCharsets.UTF_8));
	}

	@ParameterizedTest
	@ValueSource(strings = {"{}", "{\"firebaseToken\":null}", "{\"firebaseToken\":\" \"}", "", "null"})
	void aRequestWithoutATokenIsABadRequest(String body) throws Exception {
		mvc.perform(post("/api/v1/auth/exchange").contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("bad_request"));
	}

	@Test
	void ifGooglesKeysCannotBeReachedItIsOurError(CapturedOutput output) throws Exception {
		doThrow(new FirebaseAuthException(ErrorCode.UNKNOWN, "secret", null, null,
				AuthErrorCode.CERTIFICATE_FETCH_FAILED)).when(firebase).verifyIdToken("no-keys", true);

		exchange("no-keys")
				.andExpect(status().isInternalServerError())
				.andExpect(jsonPath("$.code").value("internal_error"));

		assertThat(output).contains("A request failed").doesNotContain("secret", "no-keys");
	}
}
