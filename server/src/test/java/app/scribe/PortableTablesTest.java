package app.scribe;

import static org.assertj.core.api.Assertions.assertThat;

import app.scribe.account.User;
import app.scribe.folders.Folder;
import app.scribe.notes.Note;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.hibernate.boot.MetadataSources;
import org.hibernate.boot.registry.StandardServiceRegistryBuilder;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * Hibernate writes the commands that create the tables, without a database. This
 * shows that the classes would also fit other databases. It does not run the commands.
 * The real tables come from Flyway.
 */
class PortableTablesTest {

	@TempDir
	private Path folder;

	@ParameterizedTest
	@ValueSource(strings = {"PostgreSQL", "MySQL", "Oracle"})
	void theTablesAndTheirLinksCanBeCreatedOn(String database) throws IOException {
		Path script = folder.resolve("create.sql");
		var settings = new StandardServiceRegistryBuilder()
				.applySetting("hibernate.dialect", "org.hibernate.dialect." + database + "Dialect")
				.applySetting("hibernate.boot.allow_jdbc_metadata_access", "false")
				.applySetting("hibernate.type.preferred_uuid_jdbc_type", "VARCHAR")
				.applySetting("jakarta.persistence.schema-generation.scripts.action", "create")
				.applySetting("jakarta.persistence.schema-generation.scripts.create-target", script.toString())
				.build();
		new MetadataSources(settings)
				.addAnnotatedClasses(User.class, Folder.class, Note.class)
				.buildMetadata()
				.buildSessionFactory()
				.close();

		assertThat(Files.readString(script))
				.contains("create table users", "create table folders", "create table notes")
				.contains("check (user_id is not null)")
				.containsPattern("create table folders \\([^\\n]*\\buser_id varchar2?\\(128( char)?\\) not null")
				.contains("folders_parent_fk foreign key (parent_id, user_id) references folders (id, user_id)")
				.contains("notes_folder_fk foreign key (folder_id, user_id) references folders (id, user_id)");
	}
}
