package app.scribe.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scribe.ApiTest;
import app.scribe.account.User;
import java.util.List;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/** Which requests get an answer. SignInTest shows which tokens count. */
class SecurityTest extends ApiTest {

	/** Spring's firewall refuses all other methods before the sign-in is checked. */
	private static final List<HttpMethod> METHODS = List.of(HttpMethod.GET, HttpMethod.HEAD, HttpMethod.POST,
			HttpMethod.PUT, HttpMethod.PATCH, HttpMethod.DELETE, HttpMethod.OPTIONS);

	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping mapping;

	/** Also covers addresses that are added later, because Spring lists them. */
	@Test
	void everyAddressNeedsASignIn() throws Exception {
		var addresses = new TreeSet<String>(List.of("/", "/nope", "/actuator/env"));
		mapping.getHandlerMethods().keySet().forEach(address -> addresses.addAll(address.getPatternValues()));
		assertThat(addresses).contains("/api/v1/me");

		for (String address : addresses) {
			String filledIn = address.replaceAll("\\{[^}]*}", "some-id");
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

	@Test
	void onlyTheTokenDecidesWhoIsAsking() throws Exception {
		User anna = newUser();
		String ben = newUser().getId();
		String token = tokenOf(anna);

		mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + token)
						.param("id", ben).param("userId", ben)
						.header("X-User-Id", ben)
						.contentType(MediaType.APPLICATION_JSON).content("{\"id\":\"" + ben + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(anna.getId()))
				.andExpect(header().doesNotExist("Set-Cookie"));
		// Nothing is remembered: the next request needs the token again.
		mvc.perform(get("/api/v1/me")).andExpect(status().isUnauthorized());
	}

	@Test
	void theTokenOnlyCountsInTheRightPlace() throws Exception {
		String token = tokenOf(newUser());

		// The name "Bearer" may be written in small letters.
		mvc.perform(get("/api/v1/me").header("Authorization", "bearer " + token)).andExpect(status().isOk());
		for (String header : new String[] {"", "Bearer", "Bearer ", token, "Basic " + token, "Bearer" + token}) {
			mvc.perform(get("/api/v1/me").header("Authorization", header)).andExpect(status().isUnauthorized());
		}
		// An address can end up in logs and in the history of the browser.
		mvc.perform(get("/api/v1/me").param("access_token", token)).andExpect(status().isUnauthorized());
	}
}
