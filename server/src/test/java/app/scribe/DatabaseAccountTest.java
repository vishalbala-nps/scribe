package app.scribe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.SQLException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * The running API uses the account scribe_api. Even with a bug in the API, nobody can
 * change or delete a table with it. All other tests show that it can do its work.
 */
@SpringBootTest
class DatabaseAccountTest {

	/** The code of PostgreSQL for "this account may not do that". */
	private static final String NOT_ALLOWED = "42501";

	@Autowired
	private JdbcTemplate database;

	@Test
	void theApiDoesNotUseTheAccountOfTheAdmin() {
		assertThat(database.queryForObject("select current_user", String.class)).isEqualTo("scribe_api");
	}

	@ParameterizedTest
	@ValueSource(strings = {
			"create table scribe.other (id int)",
			"create table public.other (id int)",
			"create temporary table other (id int)",
			"create schema other",
			"alter table scribe.notes add column other int",
			"alter table scribe.notes drop constraint notes_folder_fk",
			"drop index scribe.notes_folder",
			"truncate scribe.notes",
			"drop table scribe.notes",
			"drop schema scribe cascade",
			"select * from scribe.flyway_schema_history",
			"set role postgres"})
	void theApiCannot(String command) {
		assertThatThrownBy(() -> database.execute(command)).rootCause()
				.isInstanceOfSatisfying(SQLException.class,
						error -> assertThat(error.getSQLState()).isEqualTo(NOT_ALLOWED));
	}
}
