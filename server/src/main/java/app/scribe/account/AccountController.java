package app.scribe.account;

import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
class AccountController {

	private final SignIn signIn;

	AccountController(SignIn signIn) {
		this.signIn = signIn;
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
		return new Me(userId);
	}
}
