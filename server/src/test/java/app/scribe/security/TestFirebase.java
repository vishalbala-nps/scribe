package app.scribe.security;

import com.google.auth.oauth2.AccessToken;
import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import java.time.Instant;
import java.util.Date;
import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.ConfigurableApplicationContext;

/** Sets Firebase up with a made-up project, so tests need no secret file. */
public class TestFirebase implements ApplicationContextInitializer<ConfigurableApplicationContext> {

	@Override
	public void initialize(ConfigurableApplicationContext app) {
		if (FirebaseApp.getApps().isEmpty()) {
			var noRealAccess = new AccessToken("test", Date.from(Instant.now().plusSeconds(3600)));
			FirebaseApp.initializeApp(FirebaseOptions.builder()
					.setProjectId("scribe-test")
					.setCredentials(GoogleCredentials.create(noRealAccess))
					.build());
		}
	}
}
