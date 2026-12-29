package app.scribe.security;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.auth.oauth2.ServiceAccountCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.auth.FirebaseAuth;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class FirebaseConfig {

	@Bean
	public FirebaseApp firebaseApp(@Value("${scribe.firebase-key}") String key) throws IOException {
		if (!FirebaseApp.getApps().isEmpty()) {
			return FirebaseApp.getInstance();
		}
		FirebaseOptions options = FirebaseOptions.builder()
				.setCredentials(credentials(key))
				.build();
		return FirebaseApp.initializeApp(options);
	}

	/**
	 * "key" is the text of a key file, for hosts that have no place for the file itself.
	 * If it is empty, the file is read that GOOGLE_APPLICATION_CREDENTIALS points to.
	 */
	static GoogleCredentials credentials(String key) throws IOException {
		if (key.isBlank()) {
			return GoogleCredentials.getApplicationDefault();
		}
		try {
			return ServiceAccountCredentials.fromStream(new ByteArrayInputStream(key.getBytes(StandardCharsets.UTF_8)));
		}
		catch (IOException | RuntimeException error) {
			// The original error can repeat a part of the key, and this one gets logged.
			throw new IllegalStateException("SCRIBE_FIREBASE_KEY has to be the whole text of a key file from Firebase.");
		}
	}

	/** Checks Firebase tokens. */
	@Bean
	public FirebaseAuth firebaseAuth(FirebaseApp app) {
		return FirebaseAuth.getInstance(app);
	}
}
