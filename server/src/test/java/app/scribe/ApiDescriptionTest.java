package app.scribe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Writes openapi.json, the description of the API that the website is built from.
 * The library springdoc reads the addresses and fields from our controllers. This class
 * adds what it cannot know. If the file changes, look at the difference and commit it.
 */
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

		complete(api);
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

	private static void complete(ObjectNode api) {
		api.remove("servers");
		api.putObject("info").put("title", "Scribe API").put("version", "1");

		ObjectNode components = (ObjectNode) api.get("components");
		components.putObject("securitySchemes").putObject("token").put("type", "http").put("scheme", "bearer");
		api.putArray("security").addObject().putArray("token");

		ObjectNode schemas = (ObjectNode) components.get("schemas");
		schemas.forEach(schema -> {
			for (String name : List.of("folderId", "parentId")) {
				if (schema.get("properties").get(name) instanceof ObjectNode property) {
					property.putArray("type").add("string").add("null");
				}
			}
		});
		ObjectNode error = schemas.putObject("Error").put("type", "object");
		ObjectNode fields = error.putObject("properties");
		fields.putObject("code").put("type", "string");
		fields.putObject("status").put("type", "integer");
		fields.putObject("title").put("type", "string");

		var answers = new TreeSet<>(List.of("Error"));
		api.get("paths").properties().forEach(path -> path.getValue().properties().forEach(entry -> {
			ObjectNode address = (ObjectNode) entry.getValue();
			// Its numbers ("create_1") depend on the order in which Java lists the methods.
			address.remove("operationId");
			ArrayNode tags = (ArrayNode) address.get("tags");
			tags.set(0, tags.get(0).asString().replace("-controller", ""));
			if (path.getKey().equals("/api/v1/auth/exchange")) {
				address.putArray("security");
			}
			ObjectNode responses = (ObjectNode) address.get("responses");
			if (path.getKey().equals("/api/v1/export")) {
				((ObjectNode) responses.get("200")).putObject("content").putObject("application/zip")
						.putObject("schema").put("type", "string").put("format", "binary");
			}
			responses.findValuesAsString("$ref").forEach(ref -> answers.add(nameOf(ref)));
			responses.putObject("default").put("description", "An error").putObject("content")
					.putObject("application/problem+json").putObject("schema")
					.put("$ref", "#/components/schemas/Error");
		}));
		// Everything inside an answer is part of the answer too.
		for (int before = 0; before < answers.size();) {
			before = answers.size();
			for (String name : List.copyOf(answers)) {
				schemas.get(name).findValuesAsString("$ref").forEach(ref -> answers.add(nameOf(ref)));
			}
		}
		// The API always sends every field, also if it is null.
		for (String name : answers) {
			ObjectNode schema = (ObjectNode) schemas.get(name);
			ArrayNode required = schema.putArray("required");
			new TreeSet<>(schema.get("properties").propertyNames()).forEach(required::add);
		}
		// What a client has to send. Everything else in a request is optional.
		Map.of("ExchangeRequest", "firebaseToken", "NewFolder", "name", "NewName", "name",
				"MoveNote", "folderId", "MoveFolder", "parentId").forEach((name, field) ->
						((ObjectNode) schemas.get(name)).putArray("required").add(field));
	}

	private static String nameOf(String ref) {
		return ref.substring(ref.lastIndexOf('/') + 1);
	}
}
