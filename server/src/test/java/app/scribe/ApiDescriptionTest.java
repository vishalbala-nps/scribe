package app.scribe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Map;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.TestPropertySource;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Writes openapi.json, the description of the API that the website is built from. It is
 * the same one that Swagger UI shows. If it changes, look at the difference and commit it.
 */
@TestPropertySource(properties = {"springdoc.api-docs.enabled=true", "springdoc.swagger-ui.enabled=true"})
class ApiDescriptionTest extends ApiTest {

	private static final Path FILE = Path.of("openapi.json");
	private static final JsonMapper JSON = JsonMapper.builder()
			.enable(SerializationFeature.INDENT_OUTPUT, SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS).build();

	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping mapping;

	@Test
	void theFileDescribesEveryAddress() throws Exception {
		String found = ask(newUser(), HttpMethod.GET, "/v3/api-docs", null).andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
		ObjectNode api = (ObjectNode) JSON.readTree(found);

		// As a map, because only maps are written in the order of the alphabet.
		Files.writeString(FILE, JSON.writeValueAsString(JSON.convertValue(api, Map.class)).replace("\r\n", "\n") + "\n");

		var described = new TreeSet<String>();
		api.get("paths").properties().forEach(path -> path.getValue().propertyNames()
				.forEach(method -> described.add(method.toUpperCase() + " " + path.getKey())));
		var existing = new TreeSet<String>();
		mapping.getHandlerMethods().keySet().forEach(address -> address.getPatternValues().stream()
				.filter(pattern -> pattern.startsWith("/api/"))
				.forEach(pattern -> address.getMethodsCondition().getMethods()
						.forEach(method -> existing.add(method + " " + pattern))));
		assertThat(described).isEqualTo(existing).contains("GET /api/v1/export");
	}

	/** The description knows them only by this name, so one would replace the other. */
	@Test
	void whatClientsSendHasDifferentNames() {
		var types = new HashSet<Class<?>>();
		mapping.getHandlerMethods().values().forEach(method -> Arrays.stream(method.getMethodParameters())
				.filter(parameter -> parameter.hasParameterAnnotation(RequestBody.class))
				.forEach(parameter -> types.add(parameter.getParameterType())));

		assertThat(types).hasSizeGreaterThan(5);
		assertThat(types.stream().map(Class::getSimpleName)).doesNotHaveDuplicates();
	}

	/** The page itself needs no token, but everything it calls does. */
	@Test
	void swaggerUiOpensWithoutAToken() throws Exception {
		mvc.perform(get("/swagger-ui.html")).andExpect(redirectedUrl("/swagger-ui/index.html"));
		mvc.perform(get("/swagger-ui/index.html")).andExpect(status().isOk());
		mvc.perform(get("/v3/api-docs/swagger-config")).andExpect(status().isOk());
		mvc.perform(get("/v3/api-docs")).andExpect(status().isOk());
		mvc.perform(get("/api/v1/notes")).andExpect(status().isUnauthorized());
	}
}
