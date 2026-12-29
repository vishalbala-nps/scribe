package app.scribe.common;

import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Gives every error the same form: a status, a title and a "code" that clients
 * can rely on. Messages of exceptions are never sent or logged, because they can
 * contain SQL or the text of a note.
 */
@RestControllerAdvice
class ApiErrors extends ResponseEntityExceptionHandler {

	private static final Logger log = LoggerFactory.getLogger(ApiErrors.class);

	/** Errors that our own code reports on purpose. */
	@ExceptionHandler(ApiException.class)
	ResponseEntity<Object> expected(ApiException error) {
		return answer(error.getStatus(), error.getCode(), error.getDetails(), new HttpHeaders());
	}

	/** No token, or a bad one. SecurityConfig passes these on. */
	@ExceptionHandler(AuthenticationException.class)
	ResponseEntity<Object> notSignedIn(AuthenticationException error) {
		return answer(HttpStatus.UNAUTHORIZED, "unauthorized", new HttpHeaders());
	}

	/** Anything nobody expected. */
	@ExceptionHandler(Exception.class)
	ResponseEntity<Object> unexpected(Exception error) {
		log.error("A request failed", withoutMessages(error));
		return answer(HttpStatus.INTERNAL_SERVER_ERROR, "internal_error", new HttpHeaders());
	}

	/** Logs it and passes it on. If nobody answers an error, the server cuts the connection. */
	@ExceptionHandler(CutOffException.class)
	void cutOff(CutOffException error) {
		log.error("A request failed after its answer had started", error);
		throw error;
	}

	/** Errors that Spring itself recognises, such as an unknown address. */
	@Override
	protected ResponseEntity<Object> handleExceptionInternal(Exception error, Object body, HttpHeaders headers,
			HttpStatusCode status, WebRequest request) {
		HttpStatus known = HttpStatus.resolve(status.value());
		if (known == null || known.is5xxServerError()) {
			return unexpected(error);
		}
		return answer(known, known.name().toLowerCase(Locale.ROOT), headers);
	}

	private static ResponseEntity<Object> answer(HttpStatus status, String code, HttpHeaders headers) {
		return answer(status, code, Map.of(), headers);
	}

	private static ResponseEntity<Object> answer(HttpStatus status, String code, Map<String, Object> details,
			HttpHeaders headers) {
		ProblemDetail problem = ProblemDetail.forStatus(status);
		details.forEach(problem::setProperty);
		problem.setProperty("code", code);
		var answer = ResponseEntity.status(status).headers(headers);
		if (status == HttpStatus.UNAUTHORIZED) {
			// HTTP requires a 401 to say which kind of sign-in is expected.
			answer.header(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
		}
		return answer.body(problem);
	}

	/** Keeps the types and places of an error, which are enough to find it. */
	static Exception withoutMessages(Throwable error) {
		Throwable cause = error.getCause();
		Exception copy = new Exception(error.getClass().getName(), cause == null ? null : withoutMessages(cause));
		copy.setStackTrace(error.getStackTrace());
		return copy;
	}
}
