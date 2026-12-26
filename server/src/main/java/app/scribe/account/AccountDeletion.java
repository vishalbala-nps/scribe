package app.scribe.account;

import app.scribe.folders.FolderRepository;
import app.scribe.notes.NoteRepository;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** Removes a person completely. Nothing stays behind. */
@Service
class AccountDeletion {

	private final FirebaseAuth firebase;
	private final UserRepository users;
	private final NoteRepository notes;
	private final FolderRepository folders;
	private final TransactionTemplate transaction;

	AccountDeletion(FirebaseAuth firebase, UserRepository users, NoteRepository notes, FolderRepository folders,
			TransactionTemplate transaction) {
		this.firebase = firebase;
		this.users = users;
		this.notes = notes;
		this.folders = folders;
		this.transaction = transaction;
	}

	/** If this fails halfway, the same request can be sent again. */
	void delete(UUID userId) {
		Optional<User> user = users.findById(userId);
		if (user.isEmpty()) {
			return; // Already deleted.
		}
		// Firebase comes first. Once our row is gone, we no longer know whom to
		// delete there.
		deleteAtFirebase(user.get().getAuthId());

		// All or nothing: an error undoes the earlier steps.
		transaction.executeWithoutResult(status -> {
			notes.deleteAllOf(userId);
			folders.unlinkAllOf(userId);
			folders.deleteAllOf(userId);
			users.delete(userId);
		});
	}

	private void deleteAtFirebase(String authId) {
		try {
			firebase.deleteUser(authId);
		}
		catch (FirebaseAuthException error) {
			// Already gone there, for example because an earlier try stopped halfway.
			if (error.getAuthErrorCode() != AuthErrorCode.USER_NOT_FOUND) {
				throw new IllegalStateException("Firebase could not delete a user", error);
			}
		}
	}
}
