package app.scribe.account;

import app.scribe.common.ApiException;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.FirebaseToken;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Decides who is asking, on every request. The only place that turns a person at
 * Firebase into a Scribe user.
 */
@Service
public class SignIn {

	/** Firebase's reasons that mean "no". All others mean that something is broken. */
	private static final Set<AuthErrorCode> REFUSALS = Set.of(
			AuthErrorCode.INVALID_ID_TOKEN, AuthErrorCode.EXPIRED_ID_TOKEN, AuthErrorCode.REVOKED_ID_TOKEN,
			AuthErrorCode.USER_NOT_FOUND, AuthErrorCode.USER_DISABLED);

	private final FirebaseAuth firebase;
	private final UserRepository users;

	SignIn(FirebaseAuth firebase, UserRepository users) {
		this.firebase = firebase;
		this.users = users;
	}

	/** Gives the ID of the user, or an ApiException if the token does not count. */
	public String userIdOf(String firebaseToken) {
		FirebaseToken person = check(firebaseToken, false);
		// Firebase also signs people in who never proved that the email is theirs.
		if (!person.isEmailVerified()) {
			throw new ApiException(HttpStatus.FORBIDDEN, "email_not_verified");
		}
		Instant signedInAt = signedInAt(person);

		Optional<User> user = users.findById(person.getUid());
		if (user.isEmpty()) {
			// New here, or deleted. Only Firebase knows. Without this question, the
			// token of a deleted person could create the user again for up to an hour.
			check(firebaseToken, true);
			create(person.getUid());
		}
		else if (isBeforeSignOut(signedInAt, user.get())) {
			throw unauthorized();
		}
		return person.getUid();
	}

	/**
	 * The library checks the signature, the project and the expiry time by itself. With
	 * "askFirebase" it also asks over the internet if this sign-in still counts.
	 */
	private FirebaseToken check(String firebaseToken, boolean askFirebase) {
		try {
			return firebase.verifyIdToken(firebaseToken, askFirebase);
		}
		catch (FirebaseAuthException error) {
			AuthErrorCode reason = error.getAuthErrorCode();
			if (reason != null && REFUSALS.contains(reason)) {
				throw unauthorized();
			}
			// Not the fault of the token. For example, Google cannot be reached.
			throw new IllegalStateException("Firebase could not check a token", error);
		}
	}

	/** The time of the sign-in. It stays the same when the browser renews the token. */
	private static Instant signedInAt(FirebaseToken person) {
		if (person.getClaims().get("auth_time") instanceof Number seconds) {
			return Instant.ofEpochSecond(seconds.longValue());
		}
		throw unauthorized();
	}

	private static boolean isBeforeSignOut(Instant signedInAt, User user) {
		return user.getSignedOutAt() != null && signedInAt.isBefore(user.getSignedOutAt());
	}

	private void create(String userId) {
		try {
			// No transaction is open here, so "save" uses its own and is finished
			// when it returns.
			users.save(new User(userId, Instant.now()));
		}
		catch (DataIntegrityViolationException error) {
			// Fine if another request of the same person was faster.
			if (!users.existsById(userId)) {
				throw error;
			}
		}
	}

	private static ApiException unauthorized() {
		return new ApiException(HttpStatus.UNAUTHORIZED, "unauthorized");
	}
}
