package app.scribe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scribe.account.User;
import app.scribe.folders.Folder;
import app.scribe.notes.Note;
import jakarta.persistence.EntityManager;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.Environment;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.support.TransactionTemplate;

/** Starts the whole program, more than once on the same database. */
@ExtendWith(OutputCaptureExtension.class)
class RestartTest {

	private static final Instant NOW = Instant.parse("2026-01-01T00:00:00Z");

	private ConfigurableApplicationContext start() {
		return new SpringApplicationBuilder(ScribeApplication.class)
				.run("--server.port=0", "--logging.level.org.hibernate.SQL=debug");
	}

	private User newUser() {
		return new User(UUID.randomUUID().toString(), NOW);
	}

	private void save(ConfigurableApplicationContext app, Object... entities) {
		app.getBean(TransactionTemplate.class).executeWithoutResult(status -> {
			for (Object entity : entities) {
				app.getBean(EntityManager.class).persist(entity);
			}
		});
	}

	/** Changes a table by hand, which the account of the API may not do. */
	private void changeTable(Environment settings, String command) throws SQLException {
		try (var connection = DriverManager.getConnection(
				settings.getRequiredProperty("spring.datasource.url"),
				settings.getRequiredProperty("spring.flyway.user"),
				settings.getRequiredProperty("spring.flyway.password"));
				var statement = connection.createStatement()) {
			statement.execute(command);
		}
	}

	/** Spring creates a user with a password, and logs it, unless it is told not to. */
	@Test
	void onlyFirebaseCanSignPeopleIn(CapturedOutput output) {
		start().close();

		assertThat(output).contains("Started").doesNotContain("password");
	}

	@Test
	void savedDataIsStillThereAfterARestart() {
		User anna = newUser();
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
		int firstStart = output.length();

		try (var app = start()) {
			assertThat(output.toString().substring(firstStart))
					.contains("No migration necessary")
					.doesNotContain("Migrating schema", " drop ", "create table", "alter table");
			User anna = newUser();
			User ben = newUser();
			Folder bensFolder = new Folder(ben.getId(), null, "Private", NOW);
			save(app, anna, ben);
			save(app, bensFolder);

			assertThatThrownBy(() -> save(app, new Note(anna.getId(), bensFolder.getId(), "Mine", "", NOW)))
					.isInstanceOf(DataIntegrityViolationException.class);
			assertThatThrownBy(() -> save(app, new User(anna.getId(), NOW)))
					.isInstanceOf(DataIntegrityViolationException.class);
		}
	}

	/** Otherwise the first request that needs the column would fail. */
	@Test
	void theProgramDoesNotStartIfATableDoesNotFit() throws SQLException {
		Environment settings;
		try (var app = start()) {
			settings = app.getEnvironment();
		}

		changeTable(settings, "alter table scribe.notes rename column pinned to starred");
		try {
			assertThatThrownBy(() -> start().close()).rootCause().hasMessageContaining("missing column [pinned]");
		}
		finally {
			changeTable(settings, "alter table scribe.notes rename column starred to pinned");
		}
	}
}
