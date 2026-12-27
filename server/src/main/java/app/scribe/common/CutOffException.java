package app.scribe.common;

/**
 * For an error after a part of the answer was already sent. It is too late for a
 * status like 500 then, so the server cuts the connection, and the client sees that
 * the answer is not complete. The server also logs this error, so it has no messages
 * of the original one, which can contain the text of a note.
 */
public class CutOffException extends RuntimeException {

	public CutOffException(Exception error) {
		super("An answer failed after it had started", ApiErrors.withoutMessages(error));
	}
}
