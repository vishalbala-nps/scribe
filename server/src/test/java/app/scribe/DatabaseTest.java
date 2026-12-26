package app.scribe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scribe.account.User;
import app.scribe.folders.Folder;
import app.scribe.notes.Note;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.support.TransactionTemplate;

/** What the database stores, and what it refuses even if the Java code has a bug. */
@SpringBootTest
@ExtendWith(OutputCaptureExtension.class)
class DatabaseTest {

	private static final Instant NOW = Instant.parse("2026-06-15T23:30:00.123Z");

	@Autowired
	private EntityManager entities;

	@Autowired
	private TransactionTemplate transaction;

	private <T> T save(T entity) {
		transaction.executeWithoutResult(status -> entities.persist(entity));
		return entity;
	}

	private User newUser() {
		return save(new User(UUID.randomUUID().toString(), NOW));
	}

	private Note load(Note note) {
		return transaction.execute(status -> entities.find(Note.class, note.getId()));
	}

	@Test
	void aNoteComesBackAsItWasSaved() {
		User anna = newUser();
		Folder work = save(new Folder(anna, null, "Work", NOW));
		Folder trips = save(new Folder(anna, work.getId(), "Trips", NOW));
		String longText = "Zoë's café 🏕\n".repeat(50_000);

		Note note = load(save(new Note(anna, trips.getId(), "Packing", longText, NOW)));

		assertThat(note.getTitle()).isEqualTo("Packing");
		assertThat(note.getContent()).isEqualTo(longText);
		assertThat(note.getOwner().getId()).isEqualTo(anna.getId());
		assertThat(note.getFolderId()).isEqualTo(trips.getId());
		assertThat(note.isPinned()).isFalse();
		assertThat(note.getVersion()).isZero();
		assertThat(note.getUpdatedAt()).isEqualTo(NOW);
	}

	@Test
	void missingTextIsReadAsEmptyText() {
		Note note = load(save(new Note(newUser(), null, null, null, NOW)));

		assertThat(note.getTitle()).isEmpty();
		assertThat(note.getContent()).isEmpty();
	}

	@Test
	void aNoteCannotBeInAnotherUsersFolder() {
		Folder bensFolder = save(new Folder(newUser(), null, "Private", NOW));
		Note annasNote = new Note(newUser(), bensFolder.getId(), "Mine", "", NOW);

		assertThatThrownBy(() -> save(annasNote)).isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	void aFolderCannotBeInAnotherUsersFolder() {
		Folder bensFolder = save(new Folder(newUser(), null, "Private", NOW));
		Folder annasFolder = new Folder(newUser(), bensFolder.getId(), "Mine", NOW);

		assertThatThrownBy(() -> save(annasFolder)).isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	void notesAndFoldersAlwaysHaveAnOwner() {
		User anna = newUser();
		save(new Folder(anna, null, "Work", NOW));
		save(new Note(anna, null, "Mine", "", NOW));

		for (String entity : List.of("Folder", "Note")) {
			assertThatThrownBy(() -> transaction.executeWithoutResult(status -> entities
					.createQuery("update " + entity + " e set e.owner = null where e.owner = :anna")
					.setParameter("anna", anna)
					.executeUpdate())).as(entity).isInstanceOf(ConstraintViolationException.class);
		}
	}

	@Test
	void nothingCanBeSavedForADeletedUser() {
		User anna = newUser();
		transaction.executeWithoutResult(status -> entities.remove(entities.find(User.class, anna.getId())));

		assertThatThrownBy(() -> transaction.executeWithoutResult(status -> entities.persist(
				new Note(entities.getReference(User.class, anna.getId()), null, "Late", "", NOW))))
				.isInstanceOf(DataIntegrityViolationException.class);
		assertThatThrownBy(() -> transaction.executeWithoutResult(status -> entities.persist(
				new Folder(entities.getReference(User.class, anna.getId()), null, "Late", NOW))))
				.isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	void twoUsersCannotShareASignIn() {
		save(new User("same", NOW));

		assertThatThrownBy(() -> save(new User("same", NOW))).isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	void aTitleThatIsTooLongIsRefusedAndNotLogged(CapturedOutput output) {
		User anna = newUser();
		save(new Note(anna, null, "x".repeat(500), "", NOW));
		Note tooLong = new Note(anna, null, "secret" + "x".repeat(495), "", NOW);

		assertThatThrownBy(() -> save(tooLong)).isInstanceOf(DataIntegrityViolationException.class);
		assertThat(output).doesNotContain("secret");
	}
}
