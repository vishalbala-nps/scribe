package app.scribe.account;

import app.scribe.common.ApiException;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** Signs a person out on all devices, for example after somebody else got in. */
@Service
class SignOutEverywhere {

	private final FirebaseAuth firebase;
	private final UserRepository users;

	SignOutEverywhere(FirebaseAuth firebase, UserRepository users) {
		this.firebase = firebase;
		this.users = users;
	}

	/**
	 * Firebase stops renewing tokens, and the saved time makes SignIn refuse those that
	 * already exist. If this fails halfway, the same request can be sent again.
	 */
	void signOut(String userId) {
		users.saveSignOut(userId, cancelAtFirebase(userId));
	}

	/** Gives the time from which on a sign-in counts again. */
	private Instant cancelAtFirebase(String userId) {
		try {
			firebase.revokeRefreshTokens(userId);
			return Instant.ofEpochMilli(firebase.getUser(userId).getTokensValidAfterTimestamp());
		}
		catch (FirebaseAuthException error) {
			if (error.getAuthErrorCode() == AuthErrorCode.USER_NOT_FOUND) {
				throw new ApiException(HttpStatus.UNAUTHORIZED, "unauthorized");
			}
			throw new IllegalStateException("Firebase could not sign a user out", error);
		}
	}
}
