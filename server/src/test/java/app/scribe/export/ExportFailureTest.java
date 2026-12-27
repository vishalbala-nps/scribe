package app.scribe.export;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;

import app.scribe.ApiTest;
import app.scribe.account.User;
import app.scribe.notes.Note;
import app.scribe.notes.NoteRepository;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** Uses a real connection, because only that shows if a download was cut off. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class ExportFailureTest extends ApiTest {

	@LocalServerPort
	private int port;

	@MockitoSpyBean
	private NoteRepository notes;

	@Autowired
	private NoteExport export;

	private User anna;
	private Note first;
	private Note second;

	@BeforeEach
	void twoNotes() {
		anna = newUser();
		first = save(new Note(anna.getId(), null, "First", "secret one", NOW));
		second = save(new Note(anna.getId(), null, "Second", "secret two", NOW.plusSeconds(1)));
	}

	private HttpResponse<byte[]> download() throws IOException, InterruptedException {
		return HttpClient.newHttpClient().send(HttpRequest.newBuilder()
				.uri(URI.create("http://localhost:" + port + "/api/v1/export"))
				.header("Authorization", "Bearer " + tokenOf(anna)).build(), BodyHandlers.ofByteArray());
	}

	@Test
	void anErrorBeforeTheDownloadStartsIsANormalError(CapturedOutput output) throws Exception {
		doThrow(new DataAccessResourceFailureException("secret")).when(notes).titles(anna.getId());

		var answer = download();

		assertThat(answer.statusCode()).isEqualTo(500);
		assertThat(new String(answer.body())).contains("internal_error").doesNotContain("secret");
		assertThat(answer.headers().firstValue("Content-Disposition")).isEmpty();
		assertThat(output).contains("DataAccessResourceFailureException").doesNotContain("secret");
	}

	/** Otherwise somebody could think that all their notes are in the zip. */
	@Test
	void anErrorInTheMiddleCutsTheDownloadOff(CapturedOutput output) {
		doThrow(new DataAccessResourceFailureException("secret", new IllegalStateException("secret cause")))
				.when(notes).findByIdAndOwnerId(eq(second.getId()), any());

		assertThatThrownBy(this::download).isInstanceOf(IOException.class);

		assertThat(output).contains("DataAccessResourceFailureException", "IllegalStateException", "NoteExport")
				.doesNotContain("secret");
	}

	/** The same after a part of the zip has really been sent. */
	@Test
	void anErrorAfterABigNoteCutsTheDownloadOff() {
		var random = new Random(1);
		String big = random.ints(900_000, 'a', 'z').collect(StringBuilder::new, StringBuilder::appendCodePoint,
				StringBuilder::append).toString();
		save(new Note(anna.getId(), null, "Big", big, NOW.minusSeconds(1)));
		doThrow(new DataAccessResourceFailureException("secret")).when(notes)
				.findByIdAndOwnerId(eq(second.getId()), any());

		assertThatThrownBy(this::download).isInstanceOf(IOException.class);
	}

	/** Some programs keep the part they got. It must not open as if it were everything. */
	@Test
	void thePartThatWasSentIsNotACompleteZip() throws Exception {
		var paths = export.paths(anna.getId());
		var complete = new ByteArrayOutputStream();
		export.write(anna.getId(), paths, complete);
		doThrow(new DataAccessResourceFailureException("secret")).when(notes)
				.findByIdAndOwnerId(eq(second.getId()), any());
		var part = new ByteArrayOutputStream();

		assertThatThrownBy(() -> export.write(anna.getId(), paths, part))
				.isInstanceOf(DataAccessResourceFailureException.class);

		String endOfAZip = "PK\5\6";
		assertThat(complete.toString(StandardCharsets.ISO_8859_1)).contains(endOfAZip);
		assertThat(part.toString(StandardCharsets.ISO_8859_1)).doesNotContain(endOfAZip);
	}

	@Test
	void aNoteThatWasJustDeletedIsLeftOut() throws Exception {
		doReturn(Optional.empty()).when(notes).findByIdAndOwnerId(eq(first.getId()), any());

		var answer = download();

		assertThat(answer.statusCode()).isEqualTo(200);
		assertThat(ExportTest.unzip(answer.body())).isEqualTo(Map.of("Second.md", "secret two"));
	}
}
