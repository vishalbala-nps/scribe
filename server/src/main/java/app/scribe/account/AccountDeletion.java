package app.scribe.account;

import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import jakarta.persistence.EntityManager;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** Removes a person completely. Nothing stays behind. */
@Service
class AccountDeletion {

	private final FirebaseAuth firebase;
	private final UserRepository users;
	private final EntityManager entities;
	private final TransactionTemplate transaction;

	AccountDeletion(FirebaseAuth firebase, UserRepository users, EntityManager entities,
			TransactionTemplate transaction) {
		this.firebase = firebase;
		this.users = users;
		this.entities = entities;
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
			run("delete from Note n where n.owner.id = :userId", userId);
			// Some databases check each row on its own, and refuse to delete a folder
			// while another one is still inside it.
			run("update Folder f set f.parentId = null where f.owner.id = :userId", userId);
			run("delete from Folder f where f.owner.id = :userId", userId);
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

	private void run(String command, UUID userId) {
		entities.createQuery(command).setParameter("userId", userId).executeUpdate();
	}
}
