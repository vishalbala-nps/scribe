package app.scribe.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scribe.ApiTest;
import com.google.firebase.ErrorCode;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuthException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

/** From a Firebase token to a Scribe user. */
class SignInTest extends ApiTest {

	@MockitoSpyBean
	private UserRepository users;

	private ResultActions me(String token) throws Exception {
		return ask(token, HttpMethod.GET, "/api/v1/me", null);
	}

	private String token(String person) {
		return token(person, Instant.now());
	}

	private static FirebaseAuthException firebaseSays(AuthErrorCode reason) {
		return new FirebaseAuthException(ErrorCode.UNKNOWN, "secret", null, null, reason);
	}

	@Test
	void theFirstRequestCreatesTheUserAndLaterOnesUseIt() throws Exception {
		assertThat(users.existsById("anna")).isFalse();

		me(token("anna")).andExpect(status().isOk()).andExpect(jsonPath("$.id").value("anna"))
				.andExpect(header().doesNotExist("Set-Cookie"))
				.andExpect(header().string("Cache-Control", containsString("no-store")));
		assertThat(users.existsById("anna")).isTrue();
		me(token("anna")).andExpect(status().isOk()).andExpect(jsonPath("$.id").value("anna"));
	}

	/** Not only "/me": a new person can start with any address. */
	@Test
	void theVeryFirstRequestCanBeANote() throws Exception {
		ask(token("ben"), HttpMethod.POST, "/api/v1/notes", "{\"title\":\"First\"}").andExpect(status().isCreated());

		assertThat(users.existsById("ben")).isTrue();
	}

	@Test
	void firstRequestsAtTheSameMomentCreateOneUser() throws Exception {
		for (int round = 0; round < 20; round++) {
			String token = token("race-" + round);

			assertThat(together(() -> me(token), () -> me(token), () -> me(token), () -> me(token)))
					.containsOnly(200);
		}
	}

	/** Each question to Firebase is a trip over the internet. */
	@Test
	void firebaseIsOnlyAskedAboutNewPeople() throws Exception {
		String token = token("carl");
		me(token).andExpect(status().isOk());
		verify(firebase).verifyIdToken(token, true);

		String later = token("carl");
		me(later).andExpect(status().isOk());
		verify(firebase, never()).verifyIdToken(later, true);
	}

	@Test
	void anUnverifiedEmailIsForbiddenAndCreatesNoUser() throws Exception {
		String token = token("unverified", Map.of("email_verified", false, "auth_time", Instant.now().getEpochSecond()));

		for (String address : new String[] {"/api/v1/me", "/api/v1/notes", "/api/v1/export"}) {
			ask(token, HttpMethod.GET, address, null)
					.andExpect(status().isForbidden())
					.andExpect(jsonPath("$.status").value(403))
					.andExpect(jsonPath("$.code").value("email_not_verified"));
		}

		assertThat(users.existsById("unverified")).isFalse();
	}

	/** Without it, nobody can tell if the sign-in is older than the last sign-out. */
	@Test
	void aTokenThatDoesNotSayWhenThePersonSignedInIsRefused() throws Exception {
		me(token("no-time", Map.of("email_verified", true))).andExpect(status().isUnauthorized());

		assertThat(users.existsById("no-time")).isFalse();
	}

	/** These go to the real Firebase library, which refuses them. */
	@ParameterizedTest
	@ValueSource(strings = {"nonsense", "expired", "other-project", "not-signed"})
	void aBadTokenIsRefusedAndNeverRepeated(String kind, CapturedOutput output) throws Exception {
		String token = kind.equals("nonsense") ? "nonsense-token" : unsignedToken(kind);

		String answer = me(token)
				.andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.code").value("unauthorized"))
				.andExpect(jsonPath("$.detail").doesNotExist())
				.andReturn().getResponse().getContentAsString();

		assertThat(users.existsById("bad")).isFalse();
		assertThat(answer).doesNotContain(token);
		assertThat(output).doesNotContain(token);
	}

	private static String unsignedToken(String kind) {
		String project = kind.equals("other-project") ? "other-project" : "scribe-test";
		long now = Instant.now().getEpochSecond();
		long expires = kind.equals("expired") ? now - 3600 : now + 3600;
		String algorithm = kind.equals("not-signed") ? "none" : "RS256";
		return encode("""
				{"alg":"%s","kid":"test"}""".formatted(algorithm)) + "." + encode("""
				{"iss":"https://securetoken.google.com/%s","aud":"%s","sub":"bad","email_verified":true,\
				"auth_time":%d,"iat":%d,"exp":%d}""".formatted(project, project, now - 7200, now - 7200, expires))
				+ "." + encode("signature");
	}

	private static String encode(String text) {
		return Base64.getUrlEncoder().withoutPadding().encodeToString(text.getBytes(StandardCharsets.UTF_8));
	}

	/** The token itself is still good, but Firebase no longer wants this person. */
	@ParameterizedTest
	@EnumSource(names = {"USER_NOT_FOUND", "USER_DISABLED", "REVOKED_ID_TOKEN"})
	void whoeverFirebaseNoLongerAcceptsDoesNotBecomeAUser(AuthErrorCode reason) throws Exception {
		String token = token("gone");
		doThrow(firebaseSays(reason)).when(firebase).verifyIdToken(token, true);

		me(token).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("unauthorized"));

		assertThat(users.existsById("gone")).isFalse();
	}

	/** A 401 would sign people out although nothing is wrong with their token. */
	@Test
	void ifGoogleCannotBeReachedItIsOurError(CapturedOutput output) throws Exception {
		doThrow(firebaseSays(AuthErrorCode.CERTIFICATE_FETCH_FAILED))
				.when(firebase).verifyIdToken(eq("no-keys"), anyBoolean());

		me("no-keys").andExpect(status().isInternalServerError())
				.andExpect(jsonPath("$.code").value("internal_error"));

		assertThat(output).contains("A request failed").doesNotContain("secret", "no-keys");
	}

	@Test
	void ifTheDatabaseCannotBeReachedItIsOurError(CapturedOutput output) throws Exception {
		String token = token("dora");
		doThrow(new DataAccessResourceFailureException("secret")).when(users).findById(any());

		me(token).andExpect(status().isInternalServerError()).andExpect(jsonPath("$.code").value("internal_error"));

		assertThat(output).contains("A request failed").doesNotContain("secret", token);
	}
}
