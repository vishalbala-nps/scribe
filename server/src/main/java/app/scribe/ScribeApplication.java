package app.scribe;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration;
import org.springframework.context.ConfigurableApplicationContext;

/** Spring would create a user with a password, which nobody needs: people sign in at Firebase. */
@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
public class ScribeApplication {

	public static void main(String[] args) {
		var app = new SpringApplication(ScribeApplication.class);
		app.addInitializers(ScribeApplication::requireSettings);
		app.run(args);
	}

	/**
	 * Without one of these, the program stops at once and names it. Otherwise a missing
	 * password would look like a wrong one.
	 */
	static void requireSettings(ConfigurableApplicationContext app) {
		app.getEnvironment().setRequiredProperties("SCRIBE_DB_URL", "SCRIBE_DB_USER", "SCRIBE_DB_PASSWORD",
				"SCRIBE_DB_ADMIN_USER", "SCRIBE_DB_ADMIN_PASSWORD");
	}
}
