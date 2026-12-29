package app.scribe.common;

import java.util.Map;
import org.springframework.http.HttpStatus;

/** An error with a "code" that clients can react to. ApiErrors writes the answer. */
public class ApiException extends RuntimeException {

	private final HttpStatus status;
	private final String code;
	private final Map<String, Object> details;

	public ApiException(HttpStatus status, String code) {
		this(status, code, Map.of());
	}

	/** The details are added to the answer. */
	public ApiException(HttpStatus status, String code, Map<String, Object> details) {
		super(code);
		this.status = status;
		this.code = code;
		this.details = details;
	}

	HttpStatus getStatus() {
		return status;
	}

	String getCode() {
		return code;
	}

	Map<String, Object> getDetails() {
		return details;
	}
}
