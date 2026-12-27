package app.scribe.account;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
class AccountController {

	private final SignOutEverywhere signOut;
	private final AccountDeletion deletion;

	AccountController(SignOutEverywhere signOut, AccountDeletion deletion) {
		this.signOut = signOut;
		this.deletion = deletion;
	}

	record Me(String id) {
	}

	/** "@AuthenticationPrincipal" is the user ID that SignIn found, see FirebaseTokenFilter. */
	@GetMapping("/me")
	Me me(@AuthenticationPrincipal String userId) {
		return new Me(userId);
	}

	/** On all devices, also on the one that asks. */
	@PostMapping("/account/sign-out-everywhere")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void signOutEverywhere(@AuthenticationPrincipal String userId) {
		signOut.signOut(userId);
	}

	/** Deletes the person here and at Firebase, with all notes and folders. */
	@DeleteMapping("/account")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@AuthenticationPrincipal String userId) {
		deletion.delete(userId);
	}
}
