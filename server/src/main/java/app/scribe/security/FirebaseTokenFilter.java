package app.scribe.security;

import app.scribe.account.SignIn;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * Runs before every request and reads "Authorization: Bearer ...". Without a token the
 * request goes on, and SecurityConfig decides if the address needs one.
 *
 * It is not a "@Component", because Spring would then run it a second time.
 */
class FirebaseTokenFilter extends OncePerRequestFilter {

	private static final String START = "Bearer ";

	private final SignIn signIn;
	private final HandlerExceptionResolver errors;

	FirebaseTokenFilter(SignIn signIn, HandlerExceptionResolver errors) {
		this.signIn = signIn;
		this.errors = errors;
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain next)
			throws ServletException, IOException {
		String token = tokenIn(request);
		if (token != null) {
			try {
				remember(signIn.userIdOf(token));
			}
			catch (RuntimeException error) {
				// No controller runs yet, so ApiErrors has to be called by hand.
				errors.resolveException(request, response, null, error);
				return;
			}
		}
		next.doFilter(request, response);
	}

	private static String tokenIn(HttpServletRequest request) {
		String header = request.getHeader(HttpHeaders.AUTHORIZATION);
		if (header == null || !header.regionMatches(true, 0, START, 0, START.length())) {
			return null;
		}
		String token = header.substring(START.length()).trim();
		return token.isEmpty() ? null : token;
	}

	/** Only for this request. Controllers get the ID from "@AuthenticationPrincipal". */
	private static void remember(String userId) {
		SecurityContext context = SecurityContextHolder.createEmptyContext();
		context.setAuthentication(new UsernamePasswordAuthenticationToken(userId, null, List.of()));
		SecurityContextHolder.setContext(context);
	}
}
