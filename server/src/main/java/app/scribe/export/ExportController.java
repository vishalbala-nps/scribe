package app.scribe.export;

import app.scribe.common.CutOffException;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/export")
class ExportController {

	private final NoteExport export;

	ExportController(NoteExport export) {
		this.export = export;
	}

	/** Writes the zip to the client piece by piece, instead of returning it. */
	@GetMapping
	void export(@AuthenticationPrincipal String userId, HttpServletResponse response) throws IOException {
		// An error here is still answered like every other error.
		Map<UUID, String> paths = export.paths(userId);

		response.setContentType("application/zip");
		response.setHeader(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"scribe-notes.zip\"");
		response.flushBuffer(); // Sends the status 200 and the headers.
		try {
			export.write(userId, paths, response.getOutputStream());
		}
		catch (IOException | RuntimeException error) {
			throw new CutOffException(error);
		}
	}
}
