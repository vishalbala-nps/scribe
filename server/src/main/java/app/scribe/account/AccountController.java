package app.scribe.account;

import app.scribe.common.ApiException;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
class AccountController {

	private final SignIn signIn;
	private final AccountDeletion deletion;
	private final UserRepository users;

	AccountController(SignIn signIn, AccountDeletion deletion, UserRepository users) {
		this.signIn = signIn;
		this.deletion = deletion;
		this.users = users;
	}

	record ExchangeRequest(String firebaseToken) {
	}

	record Me(UUID id) {
	}

	/** The only address of the API that takes a Firebase token. */
	@PostMapping("/auth/exchange")
	SignIn.Token exchange(@RequestBody ExchangeRequest request) {
		return signIn.exchange(request.firebaseToken());
	}

	/** "@AuthenticationPrincipal" is the user ID in our token, see SecurityConfig. */
	@GetMapping("/me")
	Me me(@AuthenticationPrincipal UUID userId) {
		// Our token outlives a deleted account. This tells the website to sign out.
		if (!users.existsById(userId)) {
			throw new ApiException(HttpStatus.UNAUTHORIZED, "unauthorized");
		}
		return new Me(userId);
	}

	/** Deletes the person here and at Firebase, with all notes and folders. */
	@DeleteMapping("/account")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@AuthenticationPrincipal UUID userId) {
		deletion.delete(userId);
	}
}
