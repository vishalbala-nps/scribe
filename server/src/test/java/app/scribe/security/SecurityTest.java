package app.scribe.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseToken;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@SpringBootTest
@AutoConfigureMockMvc
@Import(SecurityTest.TestAddress.class)
@ExtendWith(OutputCaptureExtension.class)
class SecurityTest {

	/** An address that only exists in this test. */
	@RestController
	static class TestAddress {

		@GetMapping("/test/who")
		String who(@AuthenticationPrincipal String uid) {
			return uid;
		}
	}

	@Autowired
	private MockMvc mvc;

	@ParameterizedTest
	@ValueSource(strings = {"/", "/nope", "/error", "/actuator/env"})
	void everythingNeedsASignIn(String address) throws Exception {
		mvc.perform(get(address)).andExpect(status().isUnauthorized());
		mvc.perform(post(address)).andExpect(status().isUnauthorized());
	}

	@Test
	void theUserIsTheOneInTheToken() throws Exception {
		// Only Google can sign a good token, so Firebase's answer is made up here.
		FirebaseToken token = mock(FirebaseToken.class);
		when(token.getUid()).thenReturn("anna");
		FirebaseAuth firebase = mock(FirebaseAuth.class);
		when(firebase.verifyIdToken("good")).thenReturn(token);

		try (var auth = mockStatic(FirebaseAuth.class)) {
			auth.when(FirebaseAuth::getInstance).thenReturn(firebase);

			mvc.perform(get("/test/who").header("Authorization", "Bearer good"))
					.andExpect(status().isOk())
					.andExpect(content().string("anna"))
					.andExpect(header().doesNotExist("Set-Cookie"));
		}
		// Nothing is remembered: the next request needs its own token.
		mvc.perform(get("/test/who")).andExpect(status().isUnauthorized());
	}

	/** These go to the real Firebase library, which refuses them. */
	@ParameterizedTest
	@ValueSource(strings = {"nonsense", "expired", "other-project", "not-signed"})
	void aBadTokenIsRefusedAndNotLogged(String kind, CapturedOutput output) throws Exception {
		String project = kind.equals("other-project") ? "other-project" : "scribe-test";
		long now = Instant.now().getEpochSecond();
		long expires = kind.equals("expired") ? now - 3600 : now + 3600;
		String algorithm = kind.equals("not-signed") ? "none" : "RS256";
		String token = kind.equals("nonsense") ? "nonsense-token" : encode("""
				{"alg":"%s","kid":"test"}""".formatted(algorithm)) + "." + encode("""
				{"iss":"https://securetoken.google.com/%s","aud":"%s","sub":"anna","iat":%d,"exp":%d}"""
				.formatted(project, project, now - 7200, expires)) + "." + encode("signature");

		mvc.perform(get("/").header("Authorization", "Bearer " + token)).andExpect(status().isUnauthorized());

		assertThat(output).doesNotContain(token);
	}

	private static String encode(String text) {
		return Base64.getUrlEncoder().withoutPadding().encodeToString(text.getBytes(StandardCharsets.UTF_8));
	}
}
