package app.scribe;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.env.Environment;

@SpringBootTest
class TestDatabaseTest {

	@Autowired
	private Environment settings;

	/** Uses the database "postgres", which is always there and has nothing of Scribe. */
	@Test
	void noOtherDatabaseIsEverEmptied() {
		Flyway other = Flyway.configure()
				.dataSource(settings.getRequiredProperty("spring.datasource.url").replace("scribe_test", "postgres"),
						settings.getRequiredProperty("spring.flyway.user"),
						settings.getRequiredProperty("spring.flyway.password"))
				.defaultSchema("scribe")
				.load();

		assertThatThrownBy(() -> TestDatabase.emptyAndMigrate(other)).hasMessageContaining("only run on");
	}
}
