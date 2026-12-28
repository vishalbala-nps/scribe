package app.scribe;

import java.sql.Connection;
import java.sql.SQLException;
import org.flywaydb.core.Flyway;
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Empties the database once, before the first test. The API itself cannot do this,
 * because Flyway refuses it unless it is told otherwise, as it is here.
 */
@Configuration
class TestDatabase {

	private static final String NAME = "scribe_test";

	private static boolean isEmptied;

	@Bean
	FlywayMigrationStrategy emptyFirst() {
		return TestDatabase::emptyAndMigrate;
	}

	static synchronized void emptyAndMigrate(Flyway flyway) {
		refuseOtherDatabases(flyway);
		if (!isEmptied) {
			Flyway.configure().configuration(flyway.getConfiguration()).cleanDisabled(false).load().clean();
			isEmptied = true;
		}
		flyway.migrate();
	}

	/** Asks the database itself, because a wrong setting would delete somebody's notes. */
	private static void refuseOtherDatabases(Flyway flyway) {
		try (Connection connection = flyway.getConfiguration().getDataSource().getConnection()) {
			if (!NAME.equals(connection.getCatalog())) {
				throw new IllegalStateException("Tests only run on the database " + NAME);
			}
		}
		catch (SQLException error) {
			throw new IllegalStateException("The database for the tests cannot be reached", error);
		}
	}
}
