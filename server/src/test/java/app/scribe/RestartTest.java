package app.scribe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scribe.account.User;
import app.scribe.folders.Folder;
import app.scribe.notes.Note;
import jakarta.persistence.EntityManager;
import java.nio.file.Path;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.support.TransactionTemplate;

@ExtendWith(OutputCaptureExtension.class)
class RestartTest {

	@TempDir
	private Path folder;

	private ConfigurableApplicationContext start() {
		return new SpringApplicationBuilder(ScribeApplication.class)
				.run("--spring.datasource.url=jdbc:h2:file:" + folder.resolve("scribe"),
						"--server.port=0",
						"--logging.level.org.hibernate.SQL=debug");
	}

	private void save(ConfigurableApplicationContext app, Object... entities) {
		app.getBean(TransactionTemplate.class).executeWithoutResult(status -> {
			for (Object entity : entities) {
				app.getBean(EntityManager.class).persist(entity);
			}
		});
	}

	/** Spring creates a user with a password, and logs it, unless it is told not to. */
	@Test
	void onlyFirebaseCanSignPeopleIn(CapturedOutput output) {
		start().close();

		assertThat(output).contains("Started").doesNotContain("password");
	}

	@Test
	void savedDataIsStillThereAfterARestart() {
		User anna = new User("anna", Instant.parse("2026-01-01T00:00:00Z"));
		try (var app = start()) {
			save(app, anna);
		}
		try (var app = start()) {
			User found = app.getBean(EntityManager.class).find(User.class, anna.getId());
			assertThat(found.getCreatedAt()).isEqualTo(anna.getCreatedAt());
		}
	}

	@Test
	void theRulesOfTheDatabaseStayInPlaceAfterARestart(CapturedOutput output) {
		start().close();
		assertThat(output).contains("create table notes");
		int firstStart = output.length();

		try (var app = start()) {
			assertThat(output.toString().substring(firstStart)).doesNotContain(" drop ", "create table");
			Instant now = Instant.parse("2026-01-01T00:00:00Z");
			User anna = new User("anna", now);
			User ben = new User("ben", now);
			Folder bensFolder = new Folder(ben.getId(), null, "Private", now);
			save(app, anna, ben);
			save(app, bensFolder);

			assertThatThrownBy(() -> save(app, new Note(anna.getId(), bensFolder.getId(), "Mine", "", now)))
					.isInstanceOf(DataIntegrityViolationException.class);
			assertThatThrownBy(() -> save(app, new User("anna", now)))
					.isInstanceOf(DataIntegrityViolationException.class);
		}
	}
}
