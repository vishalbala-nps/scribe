package app.scribe.account;

import app.scribe.common.ApiException;
import app.scribe.security.SecurityConfig;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.FirebaseToken;
import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;

/**
 * Exchanges a Firebase token for one of ours. The only place that turns a person
 * at Firebase into a Scribe user.
 */
@Service
class SignIn {

	/** Nothing can take a token back before it expires. */
	private static final Duration VALID_FOR = Duration.ofDays(30);

	/** Firebase's reasons that mean "no". All others mean that something is broken. */
	private static final Set<AuthErrorCode> REFUSALS = Set.of(
			AuthErrorCode.INVALID_ID_TOKEN, AuthErrorCode.EXPIRED_ID_TOKEN, AuthErrorCode.REVOKED_ID_TOKEN,
			AuthErrorCode.USER_NOT_FOUND, AuthErrorCode.USER_DISABLED);

	private final FirebaseAuth firebase;
	private final UserRepository users;
	private final JwtEncoder tokens;

	SignIn(FirebaseAuth firebase, UserRepository users, JwtEncoder tokens) {
		this.firebase = firebase;
		this.users = users;
		this.tokens = tokens;
	}

	record Token(String token, long expiresInSeconds) {
	}

	Token exchange(String firebaseToken) {
		if (firebaseToken == null || firebaseToken.isBlank()) {
			throw new ApiException(HttpStatus.BAD_REQUEST, "bad_request");
		}
		FirebaseToken person = check(firebaseToken);
		// Firebase also signs people in who never proved that the email is theirs.
		if (!person.isEmailVerified()) {
			throw new ApiException(HttpStatus.FORBIDDEN, "email_not_verified");
		}
		return createToken(findOrCreate(person.getUid()));
	}

	private FirebaseToken check(String firebaseToken) {
		try {
			// "true" also asks Firebase if this person still exists. Without it, the
			// token of a deleted person could create the user again for up to an hour.
			return firebase.verifyIdToken(firebaseToken, true);
		}
		catch (FirebaseAuthException error) {
			AuthErrorCode reason = error.getAuthErrorCode();
			if (reason != null && REFUSALS.contains(reason)) {
				throw new ApiException(HttpStatus.UNAUTHORIZED, "unauthorized");
			}
			// Not the fault of the token. For example, Google cannot be reached.
			throw new IllegalStateException("Firebase could not check a token", error);
		}
	}

	private User findOrCreate(String authId) {
		return users.findByAuthId(authId).orElseGet(() -> create(authId));
	}

	private User create(String authId) {
		try {
			// No transaction is open here, so "save" uses its own and is finished
			// when it returns.
			return users.save(new User(authId, Instant.now()));
		}
		catch (DataIntegrityViolationException error) {
			// Another request of the same person was faster. Use the row it created.
			return users.findByAuthId(authId).orElseThrow(() -> error);
		}
	}

	private Token createToken(User user) {
		Instant now = Instant.now();
		JwtClaimsSet content = JwtClaimsSet.builder()
				.subject(user.getId().toString())
				.issuer(SecurityConfig.ISSUER)
				.issuedAt(now)
				.expiresAt(now.plus(VALID_FOR))
				.build();
		JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
		String token = tokens.encode(JwtEncoderParameters.from(header, content)).getTokenValue();
		return new Token(token, VALID_FOR.toSeconds());
	}
}
