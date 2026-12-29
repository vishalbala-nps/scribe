package app.scribe.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.google.auth.oauth2.ServiceAccountCredentials;
import java.security.KeyPairGenerator;
import java.util.Base64;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** A host in the cloud has no place for the key file, so its text can be a setting. */
class FirebaseConfigTest {

	@Test
	void theKeyCanBeASetting() throws Exception {
		var pair = KeyPairGenerator.getInstance("RSA").generateKeyPair();
		String privateKey = Base64.getEncoder().encodeToString(pair.getPrivate().getEncoded());
		String key = """
				{
				  "type": "service_account",
				  "project_id": "made-up",
				  "private_key_id": "1",
				  "private_key": "-----BEGIN PRIVATE KEY-----\\n%s\\n-----END PRIVATE KEY-----\\n",
				  "client_email": "api@made-up.example",
				  "client_id": "2"
				}
				""".formatted(privateKey);

		assertThat(FirebaseConfig.credentials(key)).isInstanceOfSatisfying(ServiceAccountCredentials.class,
				credentials -> {
					assertThat(credentials.getProjectId()).isEqualTo("made-up");
					assertThat(credentials.getPrivateKey()).isEqualTo(pair.getPrivate());
				});
	}

	/** Such an error ends up in the log. */
	@ParameterizedTest
	@ValueSource(strings = {"secret", "{\"secret\"", "{\"type\":\"secret\"}",
			"{\"type\":\"service_account\",\"private_key\":\"secret\"}",
			"{\"type\":\"service_account\",\"client_id\":\"1\",\"client_email\":\"2\",\"private_key_id\":\"3\",\"private_key\":\"secret\"}"})
	void aWrongKeyIsNamedButNotShown(String key) {
		assertThatThrownBy(() -> FirebaseConfig.credentials(key))
				.hasMessageContaining("SCRIBE_FIREBASE_KEY")
				.hasMessageNotContaining("secret")
				.hasNoCause();
	}
}
