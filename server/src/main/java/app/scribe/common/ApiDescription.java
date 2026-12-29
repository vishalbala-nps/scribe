package app.scribe.common;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.SpecVersion;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.stereotype.Component;

/**
 * For Swagger UI and openapi.json. The library springdoc reads the addresses and fields
 * from our controllers. This class adds what it cannot know.
 */
@Component
class ApiDescription implements OpenApiCustomizer {

	/** What a client has to send. Everything else in a request is optional. */
	private static final Map<String, String> REQUIRED = Map.of(
			"NewFolder", "name",
			"NewName", "name",
			"MoveNote", "folderId",
			"MoveFolder", "parentId");
	private static final Set<String> CAN_BE_NULL = Set.of("folderId", "parentId");

	@Override
	public void customise(OpenAPI api) {
		api.setInfo(new Info().title("Scribe API").version("1"));
		api.setServers(List.of(new Server().url("/")));
		// Swagger UI asks for this token under "Authorize".
		api.getComponents().addSecuritySchemes("token",
				new SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer")
						.description("The Firebase token of a person with a confirmed email. It is valid for one hour. "
								+ "To get one by hand, sign in on the page in server/auth-test and press Copy."));
		api.setSecurity(List.of(new SecurityRequirement().addList("token")));
		api.getPaths().get("/api/v1/account/sign-out-everywhere").getPost()
				.description("Signs this person out on all devices, also on the one that asks. "
						+ "All tokens from before are refused from now on.");
		api.getPaths().get("/api/v1/export").getGet().getResponses().get("200")
				.setContent(content("application/zip", type("string").format("binary")));

		Map<String, Schema> schemas = api.getComponents().getSchemas();
		schemas.put("Error", type("object")
				.addProperty("code", type("string"))
				.addProperty("status", type("integer"))
				.addProperty("title", type("string")));
		schemas.put("VersionConflict", type("object")
				.addProperty("code", type("string"))
				.addProperty("status", type("integer"))
				.addProperty("title", type("string"))
				.addProperty("note", new Schema<>().$ref("#/components/schemas/FullNote")));
		api.getPaths().get("/api/v1/notes/{id}").getPatch()
				.description("A title or text needs the version that it is based on.")
				.getResponses().addApiResponse("409", new ApiResponse()
						.description("The title or text was changed since that version. \"note\" is the note as it is now.")
						.content(content("application/problem+json",
								new Schema<>().$ref("#/components/schemas/VersionConflict"))));
		schemas.values().forEach(schema -> CAN_BE_NULL.forEach(field -> {
			if (schema.getProperties().get(field) instanceof Schema<?> property) {
				property.setTypes(new LinkedHashSet<>(List.of("string", "null")));
			}
		}));
		REQUIRED.forEach((name, field) -> schemas.get(name).setRequired(List.of(field)));

		api.getPaths().values().forEach(path -> path.readOperations().forEach(address -> {
			// Its numbers ("create_1") depend on the order in which Java lists the methods.
			address.setOperationId(null);
			address.setTags(address.getTags().stream().map(tag -> tag.replace("-controller", "")).toList());
			address.getResponses().addApiResponse("default", new ApiResponse().description("An error")
					.content(content("application/problem+json", new Schema<>().$ref("#/components/schemas/Error"))));
			address.getResponses().values().stream().filter(answer -> answer.getContent() != null)
					.flatMap(answer -> answer.getContent().values().stream())
					.forEach(answer -> requireEveryField(answer.getSchema(), schemas));
		}));
	}

	/** The API always sends every field of an answer, also if it is null. */
	private static void requireEveryField(Schema<?> part, Map<String, Schema> schemas) {
		if (part.getItems() != null) {
			requireEveryField(part.getItems(), schemas);
		}
		if (part.get$ref() != null) {
			Schema<?> schema = schemas.get(part.get$ref().replace("#/components/schemas/", ""));
			schema.setRequired(schema.getProperties().keySet().stream().sorted().toList());
			schema.getProperties().values().forEach(field -> requireEveryField(field, schemas));
		}
	}

	private static Content content(String type, Schema<?> schema) {
		return new Content().addMediaType(type, new MediaType().schema(schema));
	}

	private static Schema<?> type(String name) {
		return new Schema<>(SpecVersion.V31).types(Set.of(name));
	}
}
