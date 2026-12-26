package app.scribe.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@SpringBootTest
@WithMockUser
@AutoConfigureMockMvc
@Import(ApiErrorsTest.TestAddresses.class)
@ExtendWith(OutputCaptureExtension.class)
class ApiErrorsTest {

	/** Addresses that only exist in this test. */
	@RestController
	static class TestAddresses {

		@GetMapping("/test/fails")
		String fails() {
			throw new IllegalStateException("outer secret", new IllegalArgumentException("select secret from notes"));
		}

		@PostMapping("/test/body")
		String body(@RequestBody Map<String, String> body) {
			return "ok";
		}
	}

	@Autowired
	private MockMvc mvc;

	@Test
	void anUnknownAddressIsNotFound() throws Exception {
		mvc.perform(get("/nope"))
				.andExpect(status().isNotFound())
				.andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
				.andExpect(jsonPath("$.status").value(404))
				.andExpect(jsonPath("$.code").value("not_found"))
				.andExpect(jsonPath("$.detail").doesNotExist());
	}

	@Test
	void aBrowserGetsTheSameFormat() throws Exception {
		mvc.perform(get("/nope").accept(MediaType.TEXT_HTML))
				.andExpect(status().isNotFound())
				.andExpect(jsonPath("$.code").value("not_found"));
	}

	@Test
	void theWrongMethodIsRefused() throws Exception {
		mvc.perform(post("/api/v1/me"))
				.andExpect(status().isMethodNotAllowed())
				.andExpect(jsonPath("$.code").value("method_not_allowed"));
	}

	@Test
	void aBrokenBodyIsABadRequestAndIsNotRepeated(CapturedOutput output) throws Exception {
		String answer = mvc.perform(post("/test/body").contentType(MediaType.APPLICATION_JSON).content("{\"title\": secret"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("bad_request"))
				.andReturn().getResponse().getContentAsString();

		assertThat(answer).doesNotContain("secret");
		assertThat(output).doesNotContain("secret");
	}

	@Test
	void anUnexpectedErrorIsLoggedWithoutItsMessages(CapturedOutput output) throws Exception {
		String answer = mvc.perform(get("/test/fails"))
				.andExpect(status().isInternalServerError())
				.andExpect(jsonPath("$.code").value("internal_error"))
				.andReturn().getResponse().getContentAsString();

		assertThat(answer).doesNotContain("secret", "Exception", "app.scribe");
		// Enough to find the mistake: the types and the place.
		assertThat(output).contains("IllegalStateException", "IllegalArgumentException", "TestAddresses.fails");
		assertThat(output).doesNotContain("secret");
	}
}
