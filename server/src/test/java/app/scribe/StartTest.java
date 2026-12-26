package app.scribe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

@ExtendWith(OutputCaptureExtension.class)
class StartTest {

	/** The second one is "short-key", in the form of a real key. */
	@ParameterizedTest
	@ValueSource(strings = {"", "c2hvcnQta2V5"})
	void withoutAGoodKeyForTokensTheProgramDoesNotStart(String key, CapturedOutput output) {
		assertThatThrownBy(() -> SpringApplication.run(ScribeApplication.class,
				"--scribe.jwt.key=" + key, "--server.port=0", "--spring.datasource.url=jdbc:h2:mem:start"))
				.rootCause().hasMessageContaining("SCRIBE_JWT_KEY");

		assertThat(output).doesNotContain("short-key", "c2hvcnQta2V5");
	}
}
