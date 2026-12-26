package app.scribe.common;

import org.springframework.http.HttpStatus;

/** An error with a "code" that clients can react to. ApiErrors writes the answer. */
public class ApiException extends RuntimeException {

	private final HttpStatus status;
	private final String code;

	public ApiException(HttpStatus status, String code) {
		super(code);
		this.status = status;
		this.code = code;
	}

	HttpStatus getStatus() {
		return status;
	}

	String getCode() {
		return code;
	}
}
