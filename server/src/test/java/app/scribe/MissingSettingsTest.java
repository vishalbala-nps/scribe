package app.scribe;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.context.support.GenericApplicationContext;
import org.springframework.mock.env.MockEnvironment;

class MissingSettingsTest {

	@Test
	void theProgramNamesEveryMissingSettingOfTheDatabase() {
		try (var app = new GenericApplicationContext()) {
			app.setEnvironment(new MockEnvironment().withProperty("SCRIBE_DB_URL", "jdbc:postgresql://localhost/scribe"));
			ScribeApplication.requireSettings(app);

			assertThatThrownBy(app::refresh)
					.hasMessageContaining("[SCRIBE_DB_USER, SCRIBE_DB_PASSWORD, SCRIBE_DB_ADMIN_USER, SCRIBE_DB_ADMIN_PASSWORD]");
		}
	}
}
