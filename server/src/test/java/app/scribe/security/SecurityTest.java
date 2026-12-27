package app.scribe.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.params.provider.Arguments.arguments;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scribe.account.User;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.PlainJWT;
import com.nimbusds.jwt.SignedJWT;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/** Which requests get an answer, and which of our own tokens count. */
@SpringBootTest
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
class SecurityTest {

	/** The key in the settings of the tests. */
	private static final String KEY = "key-for-tests-only-not-a-secret!";
	private static final String ANNA = "id-of-anna";

	/** Spring's firewall refuses all other methods before the sign-in is checked. */
	private static final List<HttpMethod> METHODS = List.of(HttpMethod.GET, HttpMethod.HEAD, HttpMethod.POST,
			HttpMethod.PUT, HttpMethod.PATCH, HttpMethod.DELETE, HttpMethod.OPTIONS);

	@Autowired
	private MockMvc mvc;

	@Autowired
	private EntityManager entities;

	@Autowired
	private TransactionTemplate transaction;

	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping mapping;

	/** Also covers addresses that are added later, because Spring lists them. */
	@Test
	void everyAddressExceptTheExchangeNeedsASignIn() throws Exception {
		var addresses = new TreeSet<String>(List.of("/", "/nope", "/actuator/env"));
		mapping.getHandlerMethods().keySet().forEach(address -> addresses.addAll(address.getPatternValues()));
		assertThat(addresses).contains("/api/v1/me");
		assertThat(addresses.remove("/api/v1/auth/exchange")).isTrue();

		for (String address : addresses) {
			String filledIn = address.replaceAll("\\{[^}]*}", ANNA);
			for (HttpMethod method : METHODS) {
				mvc.perform(request(method, filledIn)).andExpect(status().isUnauthorized());
			}
		}
	}

	/** Only start.sh switches it on. */
	@ParameterizedTest
	@ValueSource(strings = {"/swagger-ui.html", "/swagger-ui/index.html", "/v3/api-docs", "/v3/api-docs/swagger-config"})
	void swaggerUiIsOffUnlessItIsSwitchedOn(String address) throws Exception {
		mvc.perform(get(address)).andExpect(status().isNotFound());
	}

	/** Browsers ask with OPTIONS first, without a token. */
	@Test
	void aBrowserMaySendRequestsFromOurWebsite() throws Exception {
		mvc.perform(options("/api/v1/me").header("Origin", "http://localhost:5500")
						.header("Access-Control-Request-Method", "GET")
						.header("Access-Control-Request-Headers", "authorization,content-type"))
				.andExpect(status().isOk())
				.andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5500"))
				.andExpect(header().doesNotExist("Access-Control-Allow-Credentials"));
		// The website can also read a refusal, instead of a "network error".
		mvc.perform(get("/api/v1/me").header("Origin", "http://localhost:5500"))
				.andExpect(status().isUnauthorized())
				.andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5500"));
	}

	@ParameterizedTest
	@ValueSource(strings = {"https://example.com", "http://localhost:5501", "https://localhost:5500", "null"})
	void otherWebsitesMayNot(String website) throws Exception {
		mvc.perform(options("/api/v1/me").header("Origin", website).header("Access-Control-Request-Method", "GET"))
				.andExpect(status().isForbidden())
				.andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
	}

	@Test
	void withoutATokenTheAnswerSaysWhy() throws Exception {
		mvc.perform(get("/api/v1/me"))
				.andExpect(status().isUnauthorized())
				.andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
				.andExpect(header().string("WWW-Authenticate", "Bearer"))
				.andExpect(jsonPath("$.status").value(401))
				.andExpect(jsonPath("$.code").value("unauthorized"));
	}

	private static JWTClaimsSet.Builder claims() {
		return new JWTClaimsSet.Builder()
				.subject(ANNA)
				.issuer("scribe")
				.issueTime(Date.from(Instant.now().minusSeconds(10)))
				.expirationTime(Date.from(Instant.now().plusSeconds(3600)));
	}

	private static String sign(JWTClaimsSet claims, String key) throws JOSEException {
		var token = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims);
		token.sign(new MACSigner(key));
		return token.serialize();
	}

	@Test
	void onlyTheTokenDecidesWhoIsAsking() throws Exception {
		User anna = new User("security-anna", Instant.now());
		transaction.executeWithoutResult(status -> entities.persist(anna));
		String token = sign(claims().subject(anna.getId()).build(), KEY);
		String ben = UUID.randomUUID().toString();

		mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + token)
						.param("id", ben).param("userId", ben)
						.header("X-User-Id", ben)
						.contentType(MediaType.APPLICATION_JSON).content("{\"id\":\"" + ben + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(anna.getId()))
				.andExpect(header().doesNotExist("Set-Cookie"));
		// Nothing is remembered: the next request needs the token again.
		mvc.perform(get("/api/v1/me")).andExpect(status().isUnauthorized());
		// An address that does not exist shows that the bad tokens below are really bad.
		mvc.perform(get("/nope").header("Authorization", "Bearer " + token)).andExpect(status().isNotFound());
	}

	static Stream<Arguments> badTokens() throws Exception {
		String good = sign(claims().build(), KEY);
		int middle = good.lastIndexOf('.') + 20;
		String changed = good.substring(0, middle) + (good.charAt(middle) == 'A' ? 'B' : 'A') + good.substring(middle + 1);

		// The same form as a Firebase token, which is signed with RS256.
		var likeFirebase = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID("test").build(),
				claims().issuer("https://securetoken.google.com/scribe-test").audience("scribe-test").build());
		likeFirebase.sign(new RSASSASigner(new RSAKeyGenerator(2048).generate()));

		return Stream.of(
				arguments("not a token", "nonsense-token"),
				arguments("one letter changed", changed),
				arguments("expired", sign(claims()
						.expirationTime(Date.from(Instant.now().minusSeconds(120))).build(), KEY)),
				arguments("another key", sign(claims().build(), "another-key-of-the-same-length!!")),
				arguments("another issuer", sign(claims().issuer("other").build(), KEY)),
				arguments("not signed", new PlainJWT(claims().build()).serialize()),
				arguments("a Firebase token", likeFirebase.serialize()));
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("badTokens")
	void aBadTokenIsRefusedAndNeverRepeated(String name, String token, CapturedOutput output) throws Exception {
		var answer = mvc.perform(get("/nope").header("Authorization", "Bearer " + token))
				.andExpect(status().isUnauthorized())
				.andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
				.andExpect(jsonPath("$.code").value("unauthorized"))
				.andExpect(jsonPath("$.detail").doesNotExist())
				.andReturn().getResponse();

		assertThat(answer.getContentAsString()).doesNotContain(token);
		assertThat(output).doesNotContain(token);
	}
}
