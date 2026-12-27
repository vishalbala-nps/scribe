package app.scribe;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration;

/** Spring would create a user with a password, which nobody needs: people sign in at Firebase. */
@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
public class ScribeApplication {

	public static void main(String[] args) {
		SpringApplication.run(ScribeApplication.class, args);
	}
}
